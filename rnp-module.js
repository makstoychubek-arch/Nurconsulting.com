/**
 * NR Space — Модуль РНП («Рука на пульсе»)
 * Ежедневный мониторинг бизнеса по артикулам WB
 */
const RNP = (() => {
    'use strict';
    const RNP_BUILD = '20260723-large-cab-fix';

    // ─── STATE ────────────────────────────────────────────────────────────────
    let _db = null;
    let _cab = null;
    let _callProxy = null; // async (action, params) => data
    let _settings = {
        exchangeRate: 13.5,
        calcPeriod: 7,
        usdRate: 87.5,
        defaultPlanPeriod: 'week',
        monthFrom: 6,
        monthTo: 12,
        showGiveaways: true,
        showCompetitor: true,
        taxPct: 0,
        taxOn: false,
        taxFrom: '',
        taxTo: '',
        hiddenGroups: [],
        groupNames: {},
        wbGroups: false,
    };
    const _SET_DEF = _settings;
    let _setReadCab = null; // кабинет, чьи настройки прочитаны из базы: без этого полный набор в базу не пишем
    let _setCab = null;     // чьи настройки сейчас в памяти
    let _setBase = {};      // какими были настройки при последнем чтении или записи: разница с ними и есть правка человека
    let _settingsInDb = false;
    let _articles = [];
    // Кабинет, для которого загружен _articles. Пока не совпадает с _cab —
    // список считается пустым: нельзя рисовать артикулы прошлого кабинета.
    let _articlesCab = null;
    let _paintedCab = null;
    let _mainRenderGen = 0;
    let _initInflight = null;
    let _initInflightCab = null;
    let _initDoneCab = null;
    let _cabinetColsCacheKey = '';
    let _cabinetColsCacheVal = null;

    function _yieldMain() {
        // в фоновой вкладке кадров нет: там продолжаем по таймеру, а не ждём возвращения человека
        return new Promise(r => { if (document.hidden) setTimeout(r, 0); else requestAnimationFrame(() => r()); });
    }
    let _wbEnrichmentDegraded = false;
    let _activeNm = null;
    let _activeGroup = null;   // «Общее» по одной группе: тот же вид, что «Общий», но только по её артикулам
    const SEL_PREFIX = '#sel:'; // несколько выбранных артикулов: тот же «Общий», только по ним (владелец, 21 декабря 2026)
    let _collapsedSections = new Set();
    let _financeCache = { key: '', rows: [], ts: 0 };
    let _dataCache = {}; // nmId -> { date -> row }
    let _cabTotals = {}; // date -> итоги кабинета из финотчёта WB и рекламы (для строки «Общий»)
    let _planCache = {}; // nmId -> { 'YYYY-MM-DD' -> rnp_plans row } — Задача 3: planning source of truth
    // Курс ₽→сом по датам из exchange_rates (ручной / НБКР / из отчёта WB).
    // Зафиксирован на дату, при обновлении РНП не пересчитывается.
    let _rateCache = {}; // 'YYYY-MM-DD' -> { rate, source }
    let _rateDatesSorted = [];
    let _stockCache = {}; // nmId -> { size -> { wh, transit, fbo, fbs } }
    let _stockSchemeView = 'all'; // 'all' | 'fbo' | 'fbs' — фильтр круга и таблицы размеров
    const _cabinetStateCache = new Map(); // cabinet_id -> { dataCache, stockCache, financeCache }
    let _metricsCache = new Map(); // nmId -> aggregate metrics from wb_orders+wb_stocks

    const SIZE_ORDER = ['XXS','XS','S','M','L','XL','XXL','2XL','3XL','4XL','5XL'];
    const ALL_SIZES = ['XXS','XS','S','M','L','XL','XXL','2XL','3XL','4XL','5XL'];
    const GALLERY_SIZE = 6;
    const GALLERY_DEFAULT_COMMENTS = ['', 'Нестабильно', 'СВЕРХ-КОСТЮМ', 'Рекламная таблица', 'Размерная сетка', 'Выход в прибыль'];
    const PLAN_KEYS = ['plan_orders','plan_sales','plan_impressions','plan_clicks','plan_drr','plan_ad_spend'];
    // Задача 3: raw planned quantities live in the dedicated `rnp_plans` table
    // (one row per cabinet+nm_id+plan_date), populated from the "Планирование"
    // section. This maps the legacy in-code plan metric keys to the DB columns.
    const PLAN_KEY_TO_COLUMN = {
        plan_orders: 'planned_orders',
        plan_sales: 'planned_sales',
        plan_impressions: 'planned_impressions',
        plan_clicks: 'planned_clicks',
        plan_drr: 'planned_drr',
        plan_ad_spend: 'planned_ad_spend',
    };
    const SUMMARY_TAB = 'summary';
    const GENERAL_TAB = 'general';
    const BYART_TAB = 'byart';
    const LOGI_TAB = 'logi'; // «Логистика»: логистика по артикулам (rnp-logistics.js)
    const UNCATEGORIZED = 'Без категории';
    const CABINET_ART = { nm_id: -1, name: 'Общий', manual_data: {}, cost_price: 0, logistics_unit: 0, other_costs_unit: 0 };
    const VIEW_PRESETS = {
        all: null,
        sales_finance: new Set(['sales', 'cash', 'buyout', 'expenses']),
        compact: new Set(['sales', 'expenses']),
    };

    let _userEmail = '';
    let _initGen = 0;
    let _compareNm = null;
    let _sectionView = 'all';
    let _notesCache = {};
    let _notesGenMp = null; // площадка, для которой загружены заметки «Общего» (у WB и Ozon они свои)
    /** Заметки «Общего» хранятся в базе под -1 для WB и -2 для Ozon: у площадок они разные. */
    const _noteDbNm = (nm) => (Number(nm) === -1 && _mp() === 'ozon' ? -2 : nm);
    let _strategyTab = 0;
    let _notesVisible = false;
    let _editMode = false;
    let _selAnchor = null;
    let _selEnd = null;
    let _selectionHandlersBound = false;
    let _metricRowSeq = 0;
    let _galleryCollapsed = true;
    let _marqueeRo = null;
    let _marqueeRoRaf = 0;
    let _marqueeSyncing = false;
    let _planPeriod = 'week';
    let _compareMonthKey = null;
    let _compareMonthMenuOpen = false;
    let _compareMonthMenuBound = false;
    let _phoneKpiOpen = false;
    let _phoneStockOpen = (() => {
        try { return localStorage.getItem('rnp_stock_open') === '1'; } catch (e) { return false; }
    })();
    let _stockPopBound = false;

    const FROZEN_METRIC_W = 132;
    const FROZEN_SPARK_W = 40;
    const FROZEN_COL_W = 52; // как колонка дня
    const DAY_COL_W = 52; // под шестизначное число с таблеткой; растёт вместе с выбранным шрифтом и размером цифр (_dayColW)
    const PHONE_SPARK_W = 0;
    const PHONE_TOTAL_W = 44; // «ИТОГ за период»: 9 468 крупной строкой помещается целиком

    // Спрашивается на каждую ячейку таблицы: объект запроса держим один, он сам следит за шириной.
    const _mq = {};
    function _mqHit(q) {
        try { return (_mq[q] || (_mq[q] = window.matchMedia(q))).matches; }
        catch (e) { return false; }
    }
    function _isPhone() { return _mqHit('(max-width: 768px)'); }
    function _isNarrow() { return _mqHit('(max-width: 1024px)'); }
    // Телефон: на экране всегда не меньше 7 дат и «ИТОГ» (владелец, 28 декабря 2026). День 32px (на узком экране 30–31),
    // названия строк занимают остаток, но не шире 118px. 18px это поля блока таблицы.
    function _phoneW() { return Math.max(320, Math.min(768, window.innerWidth || 390)) - 18; }
    function _phoneDayW() { const w = _phoneW(); return w >= 366 ? 32 : w >= 354 ? 31 : 30; }
    function _metricW() { return _isPhone() ? Math.max(80, Math.min(118, _phoneW() - PHONE_TOTAL_W - 7 * _phoneDayW())) : FROZEN_METRIC_W; }
    function _sparkW() { return _isPhone() ? PHONE_SPARK_W : FROZEN_SPARK_W; }
    function _frozenWeekW() { return _dayColW(); }
    function _dayColW() {
        if (_isPhone()) return _phoneDayW();
        const h = (typeof _heat !== 'undefined' && _heat) || {};
        return DAY_COL_W + ({ sheet: 3, wide: 9, mono: 4 }[h.font] || 0) + ([0, 6, 12][h.fs || 0] || 0);
    }
    const MARQUEE_CARD_MAX_H = 110;
    const MARQUEE_CARD_MIN_H = 96;
    const MARQUEE_PINNED_H = 72;
    const MARQUEE_REPS_MAX = 12;
    const PHOTO_ASPECT_W = 3 / 4;
    const MONTH_COL_W = 42;
    const MONTH_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    const CAL_MONTH_FROM = 5;
    const CAL_MONTH_TO = 11;
    const GALLERY_PHOTO_COUNT = 12;

    const STRATEGY_TABS = [
        { label: 'Комментарий', galleryIdx: 0 },
        { label: 'Нестабильно', galleryIdx: 1 },
        { label: 'СВЕРХ-КОСТЮМ (Локомотив)', galleryIdx: 2 },
        { label: 'Рекламная таб.', galleryIdx: 3 },
        { label: 'Размерная сетка', galleryIdx: 4 },
        { label: 'Выход в прибыль', galleryIdx: 5 },
    ];

    // ─── SECTIONS & METRICS ──────────────────────────────────────────────────
    const SECTIONS = [
        { id: 'sales', label: '', noHeader: true, color: '#217346', rows: [
            { key: 'orders_count',       label: 'ЗАКАЗЫ',                           type: 'int', src: 'auto',   bold: true, hero: true },
            { key: 'plan_orders',        label: 'План заказ',                       type: 'int', src: 'manual', isPlan: true },
            { key: 'spp_pct',            label: 'СПП %',                            type: 'pct', src: 'auto' },
            { key: 'sales_count',        label: 'Продажи',                          type: 'int', src: 'auto',   bold: true, hero: true },
            // «В доставке» (Ozon) убрана по просьбе владельца 23 ноября 2026: отправления в пути ещё не решены (купят или отменят), строка только путала. Данные transit_count остаются в расчёте.
            { key: 'plan_sales',         label: 'План продаж',                      type: 'int', src: 'manual', isPlan: true },
            { key: 'giveaways',          label: 'Раздачи',                          type: 'int', src: 'manual' },
            { key: 'plan_fulfillment_pct', label: 'Выполнение плана %', type: 'pct0', src: 'calc',   cl: 'planStrong', bold: true },
        ]},
        { id: 'price', label: 'ЦЕНА', color: '#6d4fe8', rows: [
            { key: 'price_disc',         label: 'Цена со скидкой',                  type: 'som', src: 'auto', carry: true, articleOnly: true },
        ]},
        { id: 'cash', label: 'Касса', color: '#1a73e8', rows: [
            { key: 'orders_sum',         label: 'Сумма Заказов',                    type: 'som', src: 'auto' },
            { key: 'sales_sum',          label: 'Сумма Продаж',                     type: 'som', src: 'auto' },
            { key: 'sales_net',          label: 'Продажи − возврат',                type: 'som', src: 'calc' }, // от владельца, 22 декабря 2026
        ]},
        { id: 'funnel', label: 'Воронка', color: '#f59e0b', rows: [
            { key: 'organic_imp_pct',    label: 'Органика переходов %',             type: 'pct',  src: 'calc' },
            { key: 'plan_impressions',   label: 'План переходов',                   type: 'int',  src: 'manual', isPlan: true },
            { key: 'clicks',             label: 'Переходы в карточку',              type: 'int',  src: 'promo' },
            { key: 'basket_pct',         label: 'Корзина%',                         type: 'pct2', src: 'promo' },
            { key: 'basket_count',       label: 'Корзина',                          type: 'int',  src: 'promo' },
            { key: 'orders_conv_pct',    label: 'Заказы%',                          type: 'pct2', src: 'calc' },
            { key: 'cro_pct',            label: 'CR0 %',                            type: 'pct2', src: 'calc' },
        ]},
        { id: 'buyout', label: 'Выкупы', color: '#06b6d4', rows: [
            { key: 'cancels_count',      label: 'Отказы',                           type: 'int',  src: 'auto' },
            { key: 'returns_count',      label: 'Возвраты',                         type: 'int',  src: 'auto' },
            { key: 'buyout_fin_pct',     label: 'Процент выкупа %',                 type: 'pct',  src: 'calc' },
            { key: 'return_pct',         label: 'Процент возврата %',               type: 'pct',  src: 'auto',  hm: 'low' },
        ]},
        { id: 'ads', label: 'Показатели РК', color: '#8b5cf6', rows: [
            // Дневной расход кампаний стоит здесь и в прибыль не идёт; из прибыли вычитается «Списание рекламы» в день, когда деньги удержал WB (владелец, 26 декабря 2026)
            { key: 'ad_spend',           label: 'Расход',                           type: 'som',  src: 'promo', hm: 'cost' },
            { key: 'plan_ad_spend',      label: 'План расхода',                    type: 'som',  src: 'manual', isPlan: true },
            { key: 'ad_impressions',     label: 'Показы',                           type: 'int',  src: 'promo' },
            { key: 'ad_clicks',          label: 'Клики',                            type: 'int',  src: 'promo' },
            { key: 'plan_clicks',        label: 'План кликов',                      type: 'int',  src: 'manual', isPlan: true },
            { key: 'ad_basket',          label: 'Корзины',                          type: 'int',  src: 'promo' },
            { key: 'ad_orders',          label: 'Заказы',                           type: 'int',  src: 'promo' },
            { key: 'ad_revenue',         label: 'Выручка',                          type: 'som',  src: 'promo' },
            { key: 'ad_ctr',             label: 'CTR',                              type: 'pct2', src: 'promo' },
            { key: 'ad_cpc',             label: 'CPC',                              type: 'dec2', src: 'promo' },
            { key: 'ad_cpm',             label: 'CPM',                              type: 'som',  src: 'calc' },
            { key: 'ad_cro',             label: 'CR',                               type: 'pct2', src: 'promo' },
            { key: 'ad_cpo',             label: 'CPO',                              type: 'som',  src: 'calc' },
            { key: 'drr_pct',            label: 'ДРР %',                            type: 'pct',  src: 'calc',  hm: 'low', big: true },
            { key: 'drr_sales_pct',      label: 'ДРРп %',                           type: 'pct',  src: 'calc',  hm: 'low' },
            { key: 'plan_drr',           label: 'ДРР (план)',                       type: 'pct',  src: 'manual', isPlan: true },
            { key: 'ad_roas',            label: 'ROAS',                             type: 'dec2', src: 'calc' },
        ]},
        { id: 'expenses', label: 'Все расходы', color: '#0ea5e9', rows: [
            { key: 'realization',        label: 'Реализация',                       type: 'som',  src: 'auto',  bold: true },
            // Ozon: баллы за скидки и корректировки вознаграждения зачитываются в комиссию (показывается, когда база отдаёт comp_pts)
            { key: 'comm_after',         label: 'Комиссия после баллов',            type: 'som',  src: 'auto',  hm: 'cost', ozOnly: true },
            { key: 'wb_commission',      label: 'Комиссия',                         type: 'som',  src: 'auto',  hm: 'cost' },
            { key: 'comm_pct_real',      label: 'Комиссия %',                       type: 'pct',  src: 'calc' },
            { key: 'acquiring_sum',      label: 'Эквайринг',                        type: 'som',  src: 'auto',  hm: 'cost' },
            { key: 'acq_pct',            label: 'Эквайринг %',                      type: 'pct',  src: 'calc' },
            { key: 'to_transfer',        label: 'К перечислению',                   type: 'som',  src: 'auto',  bold: true, articleOnly: true },
            { key: 'to_transfer_unit',   label: 'От WB на единицу',                 type: 'som',  src: 'calc',  articleOnly: true },
            { key: 'delivery_sum',       label: 'Логистика',                        type: 'som',  src: 'auto',  hm: 'cost' },
            { key: 'storage_sum',        label: 'Хранение',                         type: 'som',  src: 'auto',  hm: 'cost' },
            { key: 'acceptance_sum',     label: 'Приёмка и обработка',              type: 'som',  src: 'auto',  hm: 'cost' },
            { key: 'penalty_sum',        label: 'Штрафы',                           type: 'som',  src: 'auto',  hm: 'cost' },
            { key: 'other_disp',         label: 'Прочие удержания',                 type: 'som',  src: 'auto',  cabinetOnly: true },
            { key: 'ad_charged',         label: 'Списание рекламы',                 type: 'som',  src: 'promo' },
            { key: 'ff_sum',             label: 'Фулфилмент',                       type: 'som',  src: 'calc',  hm: 'cost' },
            { key: 'tax_sum',            label: 'Налог',                            type: 'som',  src: 'calc',  hm: 'cost' },
            { key: 'net_payout',         label: 'К выводу',                         type: 'som',  src: 'calc',  bold: true, big: true },
            { key: 'net_payout_unit',    label: 'К выводу на единицу',              type: 'som',  src: 'calc',  articleOnly: true },
            { key: 'log_per_unit',       label: 'Логистика на единицу',             type: 'som',  src: 'calc',  articleOnly: true },
            { key: 'storage_per_unit',   label: 'Хранение на единицу',              type: 'som',  src: 'calc',  articleOnly: true },
            { key: 'ad_per_unit',        label: 'Реклама на единицу',               type: 'som',  src: 'calc',  articleOnly: true },
            { key: 'ff_per_unit',        label: 'Фулфилмент на единицу',            type: 'som',  src: 'calc',  articleOnly: true },
            { key: 'cost_price_val',     label: 'Себестоимость',                    type: 'som',  src: 'settings' },
            { key: 'profit',             label: 'Прибыль',                          type: 'som',  src: 'calc',  bold: true, hm: 'profit', big: true },
            { key: 'profit_per_unit',    label: 'Прибыль на единицу',               type: 'som',  src: 'calc',  bold: true, articleOnly: true },
            { key: 'margin_pct',         label: 'Маржинальность %',                 type: 'pct',  src: 'calc',  bold: true, hm: 'margin' },
            { key: 'roi_pct',            label: 'Рентабельность %',                 type: 'pct',  src: 'calc',  bold: true },
            // Расходы вносятся здесь (нажатием на день) или в «Финансовом отчёте», хранятся в fin_expenses (владелец, 23 декабря 2026)
            { key: 'op_expense',         label: 'Операционные расходы',             type: 'som',  src: 'calc',  expense: true },
            { key: 'net_profit',         label: 'Чистая прибыль',                   type: 'som',  src: 'calc',  expense: true, bold: true, big: true },
        ]},
        { id: 'balance', label: 'Баланс WB', color: '#0ea5e9', rows: [
            { key: 'wb_balance',         label: 'Баланс WB (итого)',                type: 'som',  src: 'auto',  bold: true, cabinetOnly: true },
            { key: 'wb_for_withdraw',    label: 'Доступно к выводу',                type: 'som',  src: 'auto',  cabinetOnly: true },
            // Ozon: те же две строки, что у карточки «Баланс» на дашборде (баланс на конец дня и на начало месяца); показываются только в режиме Ozon
            { key: 'ozon_balance',       label: 'Баланс Ozon, ₽',              type: 'som',  src: 'auto',  bold: true, cabinetOnly: true, ozOnly: true },
            // Выплаты Ozon вносятся вручную по дням (дату и сумму берут в кабинете Ozon → Финансы → Выплаты), сумма в сомах
            { key: 'ozon_payout',        label: 'Выплата Ozon, с',                  type: 'som',  src: 'manual', cabinetOnly: true, ozOnly: true },
        ]},
    ];

    /** Как на карточке WB: буквы канонизируем, цифры (36, 40) не переводим в XXS–5XL. */
    function _normSize(raw) {
        const s = String(raw || '').trim().toUpperCase().replace(/,/g, '.');
        if (!s || s === '—' || s === '-' || s === '0') return '—';
        if (/^(ONE\s*SIZE|OS|UNIVERSAL|БЕЗРАЗМЕРН)/.test(s)) return 'ONE';
        const named = s.match(/^(5XL|4XL|3XL|2XL|XXXL|XXL|XXS|XS|XL|S|M|L)\b/);
        if (named) return named[1] === 'XXXL' ? '3XL' : named[1];
        return s;
    }

    function _nrDialog(title, text, type = 'warning') {
        if (typeof window.showNrDialog === 'function') window.showNrDialog(type, title, text);
        else if (window.NrUi) window.NrUi.toast(type === 'error' ? 'error' : 'info', title || text || '', title ? (text || '') : '');
    }
    // Диапазоны vol → номер basket-хоста WB. Таблица верна до vol 4997; дальше
    // WB давно нарезает хосты по-своему, а прежняя экстраполяция «по 216 vol»
    // уходила всё дальше от правды: для vol 15444 она давала basket-76, которого
    // вообще нет в DNS, — в РНП вместо фото оставалась заглушка.
    // Опорные точки ниже сняты запросами к CDN 16.09.2026 (см. вол/хост в
    // кабинетах Baza/Zevina/Elium). Настоящий источник — photo_url из карточки
    // WB, эта функция нужна лишь пока фото у артикула не заполнено.
    // [первый известный vol хоста, номер хоста] по возрастанию.
    const _BASKET_ANCHORS = [
        [2406, 16], [2626, 17], [2876, 18], [3074, 19], [3345, 20], [3911, 22],
        [3996, 23], [4143, 24], [4357, 25], [4950, 27], [5394, 28], [5978, 30],
        [6246, 31], [6479, 32], [7053, 33], [7380, 35], [7714, 36], [8493, 38],
        [8897, 39], [9208, 40], [9673, 41], [11503, 43], [12187, 44], [12678, 45], [15444, 48],
    ];
    // Шаг последних измеренных хостов: (15444 − 12402) / (48 − 44).
    const _BASKET_TAIL_STEP = 760;

    function _basketNum(vol) {
        const map = [
            [0,143,1],[144,287,2],[288,431,3],[432,719,4],
            [720,1007,5],[1008,1061,6],[1062,1115,7],[1116,1169,8],
            [1170,1313,9],[1314,1601,10],[1602,1655,11],[1656,1919,12],
            [1920,2045,13],[2046,2189,14],[2190,2405,15],
        ];
        const found = map.find(([lo, hi]) => vol >= lo && vol <= hi);
        if (found) return found[2];
        const last = _BASKET_ANCHORS[_BASKET_ANCHORS.length - 1];
        if (vol >= last[0]) return last[1] + Math.round((vol - last[0]) / _BASKET_TAIL_STEP);
        let host = _BASKET_ANCHORS[0][1];
        for (const [anchorVol, anchorHost] of _BASKET_ANCHORS) {
            if (vol < anchorVol) break;
            host = anchorHost;
        }
        return host;
    }

    const _photoResolveCache = {};
    const _photoIndexCache = {};
    const _galleryPhotosCache = {};
    const _photoProxyPending = new Set();
    const _photoProxyCooldown = {};
    const _galleryFetchAttempted = new Set();
    const PHOTO_PROXY_COOLDOWN_MS = 10 * 60 * 1000;
    const PHOTO_CACHE_V = 3;

    function _photoStorageKey() {
        return `nr_rnp_photos_v3_${_cab || 'default'}`;
    }

    function _hydratePhotoCacheFromStorage() {
        _loadVerifiedPhotoUrlsLazy();
        try {
            const raw = localStorage.getItem(_photoStorageKey());
            if (!raw || raw.length > 4_000_000) return;
            const snap = JSON.parse(raw);
            Object.entries(snap.main || {}).forEach(([id, url]) => {
                const nmId = Number(id);
                const norm = _normalizePhotoUrl(url);
                if (!norm || !nmId || !_photoUrlFitsNm(norm, nmId)) return;
                _photoResolveCache[nmId] = norm;
                const ver = _normalizePhotoUrl(snap.verified?.[id]);
                if (ver && _photoUrlFitsNm(ver, nmId)) _verifiedPhotoUrls[nmId] = ver;
            });
            Object.entries(snap.gallery || {}).forEach(([id, urls]) => {
                const nmId = Number(id);
                if (!nmId || !Array.isArray(urls)) return;
                const extras = urls.map(_normalizePhotoUrl).filter(u => u && _photoUrlFitsNm(u, nmId));
                if (!extras.length) return;
                _galleryPhotosCache[nmId] = extras;
                if (!_photoIndexCache[nmId]) _photoIndexCache[nmId] = {};
                extras.forEach((u, i) => { _photoIndexCache[nmId][i + 2] = u; });
                _galleryFetchAttempted.add(nmId);
            });
        } catch (e) {}
        Object.entries(_verifiedPhotoUrls).forEach(([id, url]) => {
            const nmId = Number(id);
            const norm = _normalizePhotoUrl(url);
            if (norm && nmId && _photoUrlFitsNm(norm, nmId) && !_photoResolveCache[nmId]) _photoResolveCache[nmId] = norm;
        });
    }

    function _hydratePhotoCacheFromDom() {
        const root = document.getElementById('tab-rnp');
        if (!root) return;
        _loadVerifiedPhotoUrlsLazy();
        root.querySelectorAll('img').forEach(img => {
            const src = img.getAttribute('src') || '';
            if (!src || src.startsWith('data:')) return;
            const fromAttr = Number(img.getAttribute('data-nmid') || 0);
            const fromUrl = _nmIdFromPhotoUrl(src);
            if (fromAttr && fromUrl && fromAttr !== fromUrl) return;
            const nmId = fromAttr || fromUrl;
            if (!nmId || !_photoUrlFitsNm(src, nmId)) return;
            const idx = parseInt(img.getAttribute('data-photo') || '1', 10) || 1;
            const norm = _normalizePhotoUrl(src) || src;
            if (idx === 1) {
                if (!_photoResolveCache[nmId]) _photoResolveCache[nmId] = norm;
                if (!_verifiedPhotoUrls[nmId]) _verifiedPhotoUrls[nmId] = norm;
            } else {
                if (!_photoIndexCache[nmId]) _photoIndexCache[nmId] = {};
                if (!_photoIndexCache[nmId][idx]) _photoIndexCache[nmId][idx] = norm;
            }
        });
    }

    function _photosCacheReady(articles) {
        const list = articles || (_articles || []).filter(a => a.is_active);
        if (!list.length) return false;
        return list.every(a => !!_cachedPhotoUrl(a, 1));
    }

    function _savePhotoCacheSnapshot(articles) {
        if (!_cab) return;
        try {
            const list = articles || (_articles || []).filter(a => a.is_active);
            const main = {};
            const gallery = {};
            const verified = {};
            list.forEach(a => {
                const id = String(a.nm_id);
                const url = _normalizePhotoUrl(_photoResolveCache[a.nm_id])
                    || _normalizePhotoUrl(a.photo_url);
                if (url) {
                    main[id] = url;
                    if (_verifiedPhotoUrls[a.nm_id]) verified[id] = _verifiedPhotoUrls[a.nm_id];
                }
                const gal = _galleryPhotosCache[a.nm_id];
                if (gal?.length) gallery[id] = gal;
            });
            const metaComplete = list.length > 0 && list.every(a => main[String(a.nm_id)]);
            const payload = { v: PHOTO_CACHE_V, ts: Date.now(), metaComplete, main, gallery, verified };
            localStorage.setItem(_photoStorageKey(), JSON.stringify(payload));
            list.forEach(a => {
                const u = main[String(a.nm_id)];
                if (u) _verifiedPhotoUrls[a.nm_id] = verified[String(a.nm_id)] || u;
            });
            localStorage.setItem('rnp_photos_v2', JSON.stringify(_verifiedPhotoUrls));
        } catch (e) { console.warn('[RNP] photo cache save failed', e); }
    }

    const _PHOTO_PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100" viewBox="0 0 80 100"><rect fill="#8e8e93" fill-opacity=".22" width="80" height="100"/><text x="40" y="52" text-anchor="middle" fill="#777" font-size="10" font-family="sans-serif">WB</text></svg>'
    );

    function _normalizePhotoUrl(url) {
        if (!url) return null;
        let u = String(url).trim();
        if (!u || u === '1.webp' || u === '1.jpg') return null;
        if (u.startsWith('//')) u = 'https:' + u;
        if (!/^https?:\/\//i.test(u)) return null;
        return u;
    }

    function _nmIdFromPhotoUrl(url) {
        const m = String(url || '').match(/\/(\d{6,})\/images\//);
        return m ? Number(m[1]) : 0;
    }
    function _photoUrlFitsNm(url, nmId) {
        const inUrl = _nmIdFromPhotoUrl(url);
        if (!inUrl || !nmId) return true;
        return inUrl === Number(nmId);
    }

    function _isWbasketGuessUrl(url) {
        return /basket-\d+\.wbbasket\.ru/i.test(String(url || ''));
    }

    // Content API returns URLs on the same basket-XX.wbbasket.ru CDN as the old
    // (broken) guessed URLs. Only URLs verified via Content API are trusted;
    // they are remembered in localStorage so they survive reloads.
    let _verifiedPhotoUrls = {};
    let _verifiedPhotoUrlsLoaded = false;
    function _loadVerifiedPhotoUrlsLazy() {
        if (_verifiedPhotoUrlsLoaded) return;
        _verifiedPhotoUrlsLoaded = true;
        try {
            const raw = localStorage.getItem('rnp_photos_v2');
            if (!raw || raw.length > 2_000_000) return;
            _verifiedPhotoUrls = JSON.parse(raw) || {};
        } catch (e) { _verifiedPhotoUrls = {}; }
    }

    function _markPhotoVerified(nmId, url) {
        _verifiedPhotoUrls[nmId] = url;
        try { localStorage.setItem('rnp_photos_v2', JSON.stringify(_verifiedPhotoUrls)); } catch (e) {}
        _savePhotoCacheSnapshot();
    }

    function _isUsablePhotoUrl(nmId, url) {
        _loadVerifiedPhotoUrlsLazy();
        const u = _normalizePhotoUrl(url);
        if (!u || u.includes('placeholder')) return null;
        if (!_photoUrlFitsNm(u, nmId)) return null;
        if (_isWbasketGuessUrl(u) && _verifiedPhotoUrls[nmId] !== u) return null;
        return u;
    }

    function _cachedPhotoUrl(art, photoIndex = 1) {
        const nmId = art?.nm_id;
        if (!nmId) return null;
        const idx = Math.max(1, photoIndex || 1);
        if (idx === 1) {
            // Адрес из карточки WB, записанный в базе, точнее угаданного хоста: сверено на 248 товарах, догадка ни разу не оказалась лучше.
            return _dbPhotoUrl(art)
                || _isUsablePhotoUrl(nmId, _photoResolveCache[nmId])
                || _isUsablePhotoUrl(nmId, art.photo_url)
                || _wbPhotoUrl(nmId, 'c246x328')
                || null;
        }
        const extra = _normalizePhotoUrl(_photoIndexCache[nmId]?.[idx])
            || _normalizePhotoUrl(_galleryPhotosCache[nmId]?.[idx - 2])
            || null;
        return extra && _photoUrlFitsNm(extra, nmId) ? extra : null;
    }

    /** Главное фото по адресу WB из базы, в размере плитки. */
    function _dbPhotoUrl(art) {
        const u = _normalizePhotoUrl(art.photo_url);
        return u && _isWbasketGuessUrl(u) && _photoUrlFitsNm(u, art.nm_id) && /\/images\/[^/]+\/1\.webp$/.test(u) ? u.replace(/\/images\/[^/]+\//, '/images/c246x328/') : null;
    }

    function _wbPhotoUrl(nmId, size = 'c246x328') {
        const n = Number(nmId);
        if (!n) return null;
        const vol = Math.floor(n / 100000);
        const part = Math.floor(n / 1000);
        const host = String(_basketNum(vol)).padStart(2, '0');
        return `https://basket-${host}.wbbasket.ru/vol${vol}/part${part}/${n}/images/${size}/1.webp`;
    }

    function _photoLetterPlaceholder(art) {
        const label = _sellerArticle(art || {});
        const ch = (label || '?').trim().charAt(0).toUpperCase() || '?';
        return 'data:image/svg+xml,' + encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100" viewBox="0 0 80 100"><rect fill="#8e8e93" fill-opacity=".22" width="80" height="100"/><text x="40" y="58" text-anchor="middle" fill="#aaa" font-size="22" font-family="sans-serif">${ch}</text></svg>`
        );
    }

    function _resetPhotoCaches() {
        Object.keys(_photoResolveCache).forEach(k => delete _photoResolveCache[k]);
        Object.keys(_photoIndexCache).forEach(k => delete _photoIndexCache[k]);
        Object.keys(_galleryPhotosCache).forEach(k => delete _galleryPhotosCache[k]);
        _photoProxyPending.clear();
        Object.keys(_photoProxyCooldown).forEach(k => delete _photoProxyCooldown[k]);
        _galleryFetchAttempted.clear();
    }

    function _clearCabinetState() {
        _dataCache = {};
        _cabTotals = {};
        _ghHealth = null; _ghLogi = null; _ghPayouts = null; _ghBalance = null; _ghKey = ''; _cabTotalsKey = '';
        _stockCache = {};
        _stockSchemeView = 'all';
        _metricsCache = new Map();
        _financeCache = { key: '', rows: [], ts: 0 };
        _notesCache = {};
        _notesGenMp = null;
        _articles = [];
        _articlesCab = null;
        _paintedCab = null;
        _activeNm = null;
        _settingsInDb = false;
        _resetPhotoCaches();
    }

    /** Артикулы текущего кабинета; чужие (ещё не перезагруженные) — не отдаём. */
    function _cabArticles() {
        return _articlesCab === _cab ? _articles : [];
    }

    function _cabinetLabel() {
        return document.getElementById('cabinet-picker-label')?.textContent?.trim() || '';
    }

    function _cabinetName() {
        const hidden = document.getElementById('cabinet-name-header')?.textContent?.trim() || '';
        const label = _cabinetLabel();
        if (hidden && hidden !== 'Кабинет') return hidden;
        if (label && label !== 'Кабинет') return label;
        return hidden || label || '';
    }

    // Falls back to a no-op-safe implementation if the host page's dom-morph
    // helper (dashboard.html) isn't loaded for some reason, so RNP never throws.
    function _domMorph() {
        if (window.domMorph && typeof window.domMorph.morphList === 'function') return window.domMorph;
        return {
            morphList(container, html) { if (container) container.innerHTML = html; },
            preserveScroll(_els, fn) {
                const snap = _snapshotPageScroll();
                const result = fn();
                _applyPageScroll(snap);
                return result;
            },
        };
    }

    // The page scroller is `.main-content`, not `window`. Also lock the RNP
    // panes and re-query after `fn` because innerHTML rebuilds replace nodes.
    const _PAGE_SCROLL_SELECTORS = [
        '.main-content',
        '#rnp-sheet-body',
        '#rnp-table-wrap',
        '.rnp-settings-articles-scroll',
        '.rnp-table-scroll',
        '.rnp-gallery-scroll',
    ];

    function _snapshotPageScroll() {
        const items = [];
        const seen = new Set();
        _PAGE_SCROLL_SELECTORS.forEach(sel => {
            document.querySelectorAll(sel).forEach(el => {
                if (!el || seen.has(el)) return;
                seen.add(el);
                items.push({ sel, id: el.id || '', left: el.scrollLeft, top: el.scrollTop });
            });
        });
        return { win: [window.scrollX, window.scrollY], items };
    }

    function _applyPageScroll(snap) {
        if (!snap) return;
        window.scrollTo(snap.win[0], snap.win[1]);
        snap.items.forEach(it => {
            let el = it.id ? document.getElementById(it.id) : null;
            if (!el && it.sel) el = document.querySelector(it.sel);
            if (!el) return;
            if (el.scrollLeft !== it.left) el.scrollLeft = it.left;
            if (el.scrollTop !== it.top) el.scrollTop = it.top;
        });
    }

    function _preserveRnpScroll(fn) {
        if (window.domMorph && typeof window.domMorph.preserveScroll === 'function') {
            return window.domMorph.preserveScroll([], fn);
        }
        const snap = _snapshotPageScroll();
        const restore = () => _applyPageScroll(snap);
        const schedule = () => {
            restore();
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => {
                    restore();
                    requestAnimationFrame(restore);
                });
            }
        };
        try {
            const result = fn();
            if (result && typeof result.then === 'function') return result.finally(schedule);
            schedule();
            return result;
        } catch (err) {
            schedule();
            throw err;
        }
    }

    function _isStaleInit(gen, cab) {
        return gen !== _initGen || cab !== _cab;
    }

    function _loadRequestId() {
        return typeof window.__nrLoadRequestId === 'function' ? window.__nrLoadRequestId() : 0;
    }

    // РНП читает только свои таблицы, поэтому чужой loadFromDB/refreshData на
    // дашборде не делает эту загрузку устаревшей — иначе любой параллельный
    // запрос дашборда убивал рендер и вкладка висела на «Загрузка данных…»
    // или показывала «Нет данных». Устаревание — только смена кабинета.
    function _isStaleLoad(snapReq, snapCab) {
        const curCab = window.currentCabinetId || _cab;
        return snapCab !== curCab || snapCab !== _cab;
    }

    const PROXY_TIMEOUT_MS = 30000;
    let _loadAbort = null;

    function _abortPendingLoad() {
        if (_loadAbort) {
            _loadAbort.abort();
            _loadAbort = null;
        }
    }

    function _isAborted(signal) {
        return !!signal?.aborted;
    }

    /** Edge Function calls with 30s timeout, 429-aware, cabinet staleness guard. */
    async function _callProxyTimed(action, params, snapCab) {
        if (!_callProxy) return null;
        const cab = snapCab ?? _cab;
        try {
            const result = await Promise.race([
                _callProxy(action, params, cab),
                new Promise((_, rej) => setTimeout(
                    () => rej(new Error(`timeout:${action}`)),
                    PROXY_TIMEOUT_MS,
                )),
            ]);
            if (cab !== _cab || cab !== (window.currentCabinetId || _cab)) return null;
            if (result == null && window._rnpWbDegraded) _wbEnrichmentDegraded = true;
            return result;
        } catch (e) {
            const msg = String(e?.message || e);
            if (msg.startsWith('timeout:')) {
                _wbEnrichmentDegraded = true;
                throw new Error(`WB API: таймаут 30 с (${action})`);
            }
            throw e;
        }
    }

    /** Aggregated orders from SQL — never pulls wb_orders.data to the client. */
    // ── Площадка: WB / Ozon / Вместе (window.NrMp). Ozon-данные приходят из SQL-функций в тех же формах, что у WB.
    const _mp = () => (window.NrMp && window.NrMp.get()) || 'wb';
    const _ozMem = new Map();
    function _ozCacheKey(fn, args, cab) { return 'nr_oz_' + fn + '_' + (cab || _cab) + '_' + JSON.stringify(args); }
    /** Ozon-строки: сразу из кэша устройства, свежие тянем в фоне и подставляем без перерисовки каркаса. */
    async function _ozCall(fn, args, onFresh, forCab) {
        const cab = forCab || _cab; // дашборд спрашивает свой кабинет: РНП мог ещё не открываться или помнить прежний
        const key = _ozCacheKey(fn, args, cab);
        let cached = _ozMem.get(key);
        if (cached === undefined) { try { const raw = localStorage.getItem(key); if (raw) cached = JSON.parse(raw); } catch (_) { cached = undefined; } }
        const fresh = async () => {
            const { data, error } = await (_db || window.supabase).rpc(fn, Object.assign({ p_cabinet: cab }, args));
            if (error) throw new Error(error.message);
            const rows = Array.isArray(data) ? data : [];
            const prev = _ozMem.get(key);
            _ozMem.set(key, rows);
            try { localStorage.setItem(key, JSON.stringify(rows)); } catch (_) { /* место кончилось: останется память */ }
            return { rows, changed: prev !== undefined ? JSON.stringify(prev) !== JSON.stringify(rows) : (cached !== undefined && JSON.stringify(cached) !== JSON.stringify(rows)) };
        };
        const apply = (r, force) => { if (onFresh) onFresh(r.rows); if ((force || r.changed) && cab === _cab && _mp() !== 'wb') _mpRefreshSoon(); };
        if (cached !== undefined) {
            _ozMem.set(key, cached);
            _bgFresh(key, cab, fresh, (r) => apply(r, false), true);
            return cached.slice();
        }
        try { return (await fresh()).rows.slice(); } catch (e) {
            // Памяти за этот период нет (новый день) и база не ответила: не молчим нулями, повторяем в фоне и подставляем
            _bgFresh(key, cab, fresh, (r) => apply(r, true), false, 1);
            throw e;
        }
    }
    // Свежие строки в фоне. Не получилось (таймаут базы, сеть): повторяем с паузой, а если и это не вышло, коротко говорим об этом,
    // а не молчим (владелец, 23 ноября 2026: Ozon показал картину двухдневной давности, последние дни были нулями).
    const _bgBusy = new Set();
    function _bgFresh(key, cab, fresh, ok, hasOld, from) {
        if (_bgBusy.has(key)) return;
        _bgBusy.add(key);
        const pause = window.__ozRetryMs || [2000, 6000, 15000];
        const fail = (n) => {
            if (cab !== _cab) { _bgBusy.delete(key); return; }
            if (n < 3) { setTimeout(() => run(n + 1), pause[n]); return; }
            _bgBusy.delete(key);
            if (_mp() === 'wb' || !/ozon_/.test(key) || window.__ozStaleToast) return;
            window.__ozStaleToast = true; setTimeout(() => { window.__ozStaleToast = false; }, 120000);
            try { NrUi.toast('warning', 'Ozon: свежие данные не загрузились', (hasOld ? 'Показаны прежние цифры.' : 'Последние дни могут быть пустыми.') + ' Попробуйте обновить страницу чуть позже.'); } catch (e) { /* без подсказки */ }
        };
        const run = (n) => fresh().then((r) => { _bgBusy.delete(key); ok(r); }, () => fail(n));
        if (from) fail(from - 1); else run(0);
    }
    let _mpRefreshT = 0;
    function _mpRefreshSoon() {
        clearTimeout(_mpRefreshT);
        _mpRefreshT = setTimeout(() => { if (document.querySelector('#tab-rnp.active')) { _fetchInflight.clear(); window._rnpLoadedForCabinet = null; openMain(true); } }, 400);
    }
    function _ozRange(filters) {
        const f = filters || [];
        const g = (op) => (f.find((x) => x.column === 'date' && x.op === op) || {}).value;
        const to = g('lte') || _wbTodayStr();
        const from = g('gte') || new Date(Date.parse(to) - 120 * 864e5).toISOString().slice(0, 10);
        return { p_from: from, p_to: to };
    }
    async function _ozRows(table, filters) {
        let rows = [];
        if (table === 'rnp_articles') {
            // На Ozon укороченные и оверсайз заведены отдельными товарами, а не одной склейкой: группы по артикулу продавца, а не по общему названию карточки.
            rows = (await _ozCall('ozon_rnp_articles', {})).map((r) => {
                const n = String(r.name || '').toLowerCase();
                const cat = /^свитер/.test(n) ? 'Свитера' : /^костюм_укороч/.test(n) ? 'Костюм укороченный' : /^костюм_оверсайз/.test(n) ? 'Костюм оверсайз' : /^пиджак/.test(n) ? 'Пиджак оверсайз' : /^спорт/.test(n) ? 'Спорт рич' : (r.card_title || r.category || '');
                return Object.assign({}, r, { category: cat, subject_name: cat });
            });
        }
        else if (table === 'wb_stocks') rows = await _ozCall('ozon_stock_rows', {});
        else if (table === 'rnp_daily_data') { const rg = _ozRange(filters); const cab = _cab; rows = await _rangeSwr('ozon_finance_daily', cab, rg.p_from, rg.p_to, 'date', (f, t) => _rpcRows('ozon_finance_daily', { p_cabinet: cab, p_from: f, p_to: t }), _mpRefreshSoon, (f, t, put) => _ozCall('ozon_finance_daily', { p_from: f, p_to: t }, put)); }
        else return [];
        const nm = (filters || []).find((x) => x.column === 'nm_id' && x.op === 'eq');
        if (nm) rows = rows.filter((r) => Number(r.nm_id) === Number(nm.value));
        const sch = (filters || []).find((x) => x.column === 'stock_scheme' && x.op === 'eq');
        if (sch) rows = rows.filter((r) => r.stock_scheme === sch.value);
        return rows;
    }
    const _MP_TABLES = { rnp_articles: 1, wb_stocks: 1, rnp_daily_data: 1, advertising_daily_stats: 1 };


    // ── Данные по дням из памяти: один накопленный отрезок на кабинет и запрос, а не снимок на каждый период ──
    // Выбрали другой период внутри уже загруженного отрезка (или вернулись на него): строки готовы сразу,
    // свежие тянем в фоне и подставляем без перерисовки каркаса. Отрезок растёт: соседние периоды склеиваются.
    // После загрузки в фоне подтягиваем 90 дней и другую площадку, чтобы смена периода и WB/Ozon шли мгновенно.
    const _rngMem = new Map();
    const _rngDay = (r, f) => String(r[f] || '').slice(0, 10);
    const _rngAdd = (iso, d) => new Date(Date.parse(iso) + d * 864e5).toISOString().slice(0, 10);
    function _rngLoad(key) {
        let c = _rngMem.get(key);
        if (c === undefined) {
            try { const raw = localStorage.getItem(key); c = raw ? JSON.parse(raw) : null; } catch (_) { c = null; }
            _rngMem.set(key, c || null);
        }
        return c || null;
    }
    function _rngStore(key, from, to, rows, field) {
        const c = _rngLoad(key);
        let nf = from, nt = to, keep = [];
        if (c && from <= _rngAdd(c.to, 1) && to >= _rngAdd(c.from, -1)) {
            nf = c.from < from ? c.from : from;
            nt = c.to > to ? c.to : to;
            keep = (c.rows || []).filter((r) => { const d = _rngDay(r, field); return d < from || d > to; });
        }
        const next = { from: nf, to: nt, rows: keep.concat(rows), at: Date.now() };
        _rngMem.set(key, next);
        try { localStorage.setItem(key, JSON.stringify(next)); } catch (_) { /* места нет: останется память */ }
        return next;
    }
    async function _rangeSwr(fn, cab, from, to, field, getFresh, onChanged, miss) {
        const key = 'nr_rng_v1_' + fn + '_' + cab;
        const slice = (c) => c.rows.filter((r) => { const d = _rngDay(r, field); return d >= from && d <= to; });
        const c = _rngLoad(key);
        const fresh = async () => {
            const rows = await getFresh(from, to);
            const arr = Array.isArray(rows) ? rows : [];
            const before = _rngLoad(key);
            const was = before && from >= before.from && to <= before.to ? JSON.stringify(slice(before)) : null;
            const next = _rngStore(key, from, to, arr, field);
            return { rows: arr, changed: was !== null && was !== JSON.stringify(slice(next)) };
        };
        if (c && from >= c.from && to <= c.to) {
            if (Date.now() - c.at > 20000) _bgFresh(key + from + to, cab, fresh, (r) => { if (r.changed && onChanged && cab === _cab) onChanged(); }, true);
            return slice(c);
        }
        // Ещё не накоплено: для Ozon берём прежний путь с кэшем устройства по точному периоду, повторами и сообщением при сбое.
        if (miss) {
            try {
                const arr = await miss(from, to, (rows) => _rngStore(key, from, to, rows, field));
                _rngStore(key, from, to, arr, field);
                return arr;
            } catch (e) {
                if (!c) throw e;
                return slice(c); // прошлые дни из памяти; недостающие подставит фоновый повтор
            }
        }
        const r = await fresh();
        return r.rows;
    }
    /** Фон: достаём 90 дней вперёд (период любой длины внутри уже готов) и другую площадку. */
    let _prefetchKey = '';
    let _stocksMemo = null;
    // Прогрев не чаще раза в 20 минут на устройстве: раньше отметка жила до обновления страницы, и каждое F5 заново считало самые тяжёлые отчёты
    const _WARM_MS = 20 * 60e3;
    function _warmDone(k, sig) { try { const v = String(localStorage.getItem('nr_warm_' + k) || '').split('|'); return v[1] === sig && Date.now() - Number(v[0]) < _WARM_MS; } catch (e) { return false; } }
    function _warmMark(k, sig) { try { localStorage.setItem('nr_warm_' + k, Date.now() + '|' + sig); } catch (e) { /* без памяти прогреем ещё раз */ } }
    function _prefetchWarm(from, to) {
        const cab = _cab;
        const key = cab + '|' + _mp();
        if (!cab || !_db || _prefetchKey === key) return;
        _prefetchKey = key;
        const run = () => {
            if (cab !== _cab) return;
            const today = _wbTodayStr();
            const wFrom = _rngAdd(today, -89), mark = '90_' + key.replace('|', '_'); let ok = true;
            if (_warmDone(mark, today)) return;
            const a = (window.NrMp && window.NrMp.avail && window.NrMp.avail()) || {};
            const jobs = [];
            if (a.wb !== false) jobs.push(() => _rangeSwr('rnp_orders_daily', cab, wFrom, today, 'order_date', (f, t) => _rpcRows('rnp_orders_daily', { p_cabinet_id: cab, p_from: f, p_to: t })));
            if (a.ozon) {
                jobs.push(() => _rangeSwr('ozon_orders_daily', cab, wFrom, today, 'order_date', (f, t) => _rpcRows('ozon_orders_daily', { p_cabinet: cab, p_from: f, p_to: t })));
                jobs.push(() => _rangeSwr('ozon_finance_daily', cab, wFrom, today, 'date', (f, t) => _rpcRows('ozon_finance_daily', { p_cabinet: cab, p_from: f, p_to: t })));
                jobs.push(() => _ozCall('ozon_rnp_articles', {}));
                jobs.push(() => _ozCall('ozon_stock_rows', {}));
            }
            // по одному, чтобы не мешать тому, что человек делает сейчас
            jobs.reduce((p, j) => p.then(() => (cab === _cab ? j().catch(() => { ok = false; }) : (ok = false))), Promise.resolve()).then(() => { if (ok) _warmMark(mark, today); });
        };
        if (window.requestIdleCallback) window.requestIdleCallback(() => setTimeout(run, 1500), { timeout: 6000 }); else setTimeout(run, 3000);
    }
    async function _rpcRows(fn, args) {
        const { data, error } = await _db.rpc(fn, args);
        if (error) throw new Error(error.message);
        return Array.isArray(data) ? data : [];
    }

    async function _fetchOrdersDaily(from, to, snapCab, snapReq) {
        if (!_db || !_cab) return [];
        const mp = _mp();
        if (mp !== 'wb') {
            const oz = await _rangeSwr('ozon_orders_daily', _cab, from, to, 'order_date', (f, t) => _rpcRows('ozon_orders_daily', { p_cabinet: _cab, p_from: f, p_to: t }), _mpRefreshSoon, (f, t, put) => _ozCall('ozon_orders_daily', { p_from: f, p_to: t }, put));
            if (_isStaleLoad(snapReq, snapCab)) return null;
            if (mp === 'ozon') return oz;
            const wb = await _fetchOrdersDailyWb(from, to, snapCab, snapReq);
            if (wb === null) return null;
            return (Array.isArray(wb) ? wb : []).concat(oz);
        }
        return _fetchOrdersDailyWb(from, to, snapCab, snapReq);
    }

    async function _fetchOrdersDailyWb(from, to, snapCab, snapReq) {
        const cab = _cab;
        const rows = await _rangeSwr('rnp_orders_daily', cab, from, to, 'order_date', (f, t) => _rpcRows('rnp_orders_daily', { p_cabinet_id: cab, p_from: f, p_to: t }), _mpRefreshSoon);
        if (_isStaleLoad(snapReq, snapCab)) return null;
        return rows;
    }

    async function _fetchCabinetNmIds(snapCab, snapReq) {
        if (!_db || !_cab) return [];
        const { data, error } = await _db.rpc('cabinet_wb_nm_ids', { p_cabinet_id: _cab });
        if (error) throw new Error(error.message);
        if (_isStaleLoad(snapReq, snapCab)) return null;
        return Array.isArray(data) ? data : [];
    }

    /** Что сказать при сбое: наш текст по-русски показываем, ответ сервера (английский, коды) нет. */
    function _failText(detail) { const t = String(detail || ''); return !t || _isTempErr(t) || !/[а-яё]/i.test(t) ? '' : t; }

    function _setRnpSheetState(kind, detail) {
        const body = document.getElementById('rnp-sheet-body');
        if (!body) return;
        if ((kind === 'loading' || kind === 'empty' || kind === 'error') && _rnpMainRendered()) return;
        if (kind === 'loading') return;
        if (kind === 'error') {
            const msg = _failText(detail);
            if (!msg && window.NrUi) { body.innerHTML = NrUi.failHtml('rnp-main', () => openMain()); return; }
            body.innerHTML = `<div class="p-10 text-center" style="color:var(--text-muted)">
              <p class="mb-4">${String(msg).replace(/</g, '&lt;')}</p>
              <button type="button" class="rnp-action-btn" onclick="RNP.openMain()">Повторить</button>
            </div>`;
            return;
        }
        if (kind === 'empty') {
            body.innerHTML = `<div class="p-10 text-center" style="color:var(--text-muted)">
              <p class="mb-4">${detail || 'Нет данных за выбранный период. Обновите синхронизацию на дашборде.'}</p>
              <button type="button" class="rnp-action-btn" onclick="RNP.openMain()">Повторить</button>
            </div>`;
        }
    }

    function _setRnpTabState(kind, detail) {
        const el = document.getElementById('tab-rnp');
        if (!el) return;
        if (kind === 'error' && _rnpMainRendered()) return;
        if (kind === 'error') {
            const msg = _failText(detail) || 'Не удалось загрузить';
            el.innerHTML = `<div class="glass rounded-2xl p-14 text-center" style="color:var(--text-muted)">
              <p class="mb-4">${String(msg).replace(/</g, '&lt;')}</p>
              <button type="button" class="rnp-action-btn" onclick="RNP.openMain()">Повторить</button>
            </div>`;
        }
    }

    // Одинаковые запросы, идущие одновременно (РНП берёт rnp_daily_data сразу из нескольких мест),
    // качаем один раз; каждому вызывающему отдаём свою копию массива.
    const _fetchInflight = new Map();
    function _fetchAllRows(table, filters, columns = '*') {
        if (!_db) return Promise.resolve([]);
        let key = '';
        try { key = table + '|' + columns + '|' + JSON.stringify(filters || []) + '|' + _cab + '|' + _mp(); } catch (e) { key = ''; }
        if (key && _fetchInflight.has(key)) return _fetchInflight.get(key).then(rows => rows.slice());
        const pr = _fetchAllRowsRaw(table, filters, columns);
        if (key) {
            _fetchInflight.set(key, pr);
            // Результат держим ещё пару секунд: предзагрузка и основной код берут одни и те же строки.
            // Неудачный ответ не держим: иначе «Повторить» сразу после сбоя получал бы его же.
            const drop = () => { if (_fetchInflight.get(key) === pr) _fetchInflight.delete(key); };
            const done = () => { if (_partialFetch.has(table)) drop(); else setTimeout(drop, 3000); };
            pr.then(done, drop);
        }
        return pr.then(rows => rows.slice());
    }

    async function _fetchAllRowsRaw(table, filters, columns = '*') {
        const mp = _mp();
        if (mp === 'wb' || !_MP_TABLES[table]) return _fetchAllRowsWb(table, filters, columns);
        _pwRecord(table, filters); // период запоминается и для Ozon: прогрев берёт тот же
        const oz = await _ozRows(table, filters).catch((e) => { console.warn('[RNP] Ozon ' + table + ':', e.message); return []; });
        if (mp === 'ozon') return oz;
        return (await _fetchAllRowsWb(table, filters, columns)).concat(oz);
    }

    // Таблицы, которые в последний раз загрузились не до конца (страница не прошла даже со второй попытки)
    const _partialFetch = new Set();
    let _noSnap = false; // свежая выгрузка в обход кэша устройства (после правки себестоимости в «Товарах»)
    // Порядок по дате и артикулу (уникален в кабинете) идёт по индексу; по id база перебирала всю таблицу и падала по таймауту.
    const _PAGE_ORDER = { rnp_daily_data: ['date', 'nm_id'], advertising_daily_stats: ['stat_date', 'campaign_id'], goods_daily_stocks: ['id'], rnp_articles: ['id'], rnp_plans: ['id'], fbs_orders: ['order_id'], wb_stocks: ['nm_id', 'warehouse_name', 'tech_size', 'stock_scheme'] };
    async function _fetchAllRowsWb(table, filters, columns = '*') {
        // Сначала упакованная выгрузка с кэшем устройства (nr-snap.js): одна компактная загрузка вместо десятков страниц.
        // null = не получилось / не подходит, идём прежним постраничным путём.
        if (window.NrSnap && !_noSnap) {
            _pwRecord(table, filters);
            const packed = await window.NrSnap.fetchRows(_db, table, filters, columns);
            if (packed) { _partialFetch.delete(table); return packed; }
        }
        _partialFetch.delete(table);
        const PAGE = 1000;
        const MAX_PAGES = 40;
        const BATCH = 6; // страницы после первой тянем пачками параллельно, а не по одной
        const pageQuery = (from) => {
            // Без сортировки страницы по 1000 строк могут пересекаться и терять строки: порядок по ключу стабилен
            let query = _db.from(table).select(columns);
            for (const oc of (_PAGE_ORDER[table] || [])) query = query.order(oc, { ascending: true });
            query = query.range(from, from + PAGE - 1);
            for (const f of (filters || [])) {
                if (f.op === 'eq') query = query.eq(f.column, f.value);
                else if (f.op === 'gte') query = query.gte(f.column, f.value);
                else if (f.op === 'lte') query = query.lte(f.column, f.value);
                else if (f.op === 'in') query = query.in(f.column, f.value);
                else if (f.op === 'notIsNull') query = query.not(f.column, 'is', null);
            }
            return query;
        };
        let all = [];
        let page = 0;
        let prevSig = '';
        let finished = false;
        while (!finished && page < MAX_PAGES) {
            const n = page === 0 ? 1 : Math.min(BATCH, MAX_PAGES - page);
            const results = await Promise.all(Array.from({ length: n }, (_, k) => pageQuery((page + k) * PAGE)));
            for (let k = 0; k < results.length; k++) {
                let { data, error } = results[k];
                // Одна неудачная страница (обрыв сети, перегрузка базы) не должна молча обрезать данные: пробуем ещё раз
                if (error) {
                    await new Promise((r) => setTimeout(r, 500));
                    const again = await pageQuery((page + k) * PAGE);
                    data = again.data; error = again.error;
                }
                if (error) { console.error(`[RNP fetchAllRows] ${table}:`, error.message); _partialFetch.add(table); finished = true; break; }
                if (!data?.length) { finished = true; break; }
                const sig = [data.length, data[0], data[data.length >> 1], data[data.length - 1]].map((x) => JSON.stringify(x)).join('|');
                if (sig === prevSig && data.length >= PAGE) {
                    console.warn(`[RNP fetchAllRows] duplicate page ${table} @${(page + k) * PAGE}`);
                    finished = true; break;
                }
                prevSig = sig;
                all = all.concat(data);
                if (data.length < PAGE || all.length > 100000) { finished = true; break; }
            }
            page += n;
        }
        if (!finished && page >= MAX_PAGES) console.warn(`[RNP fetchAllRows] page cap ${table}`);
        return all;
    }

    // Ключ кэша состояния: кабинет и площадка (у WB и Ozon свои артикулы, склейки, остатки и цифры).
    const _stKey = (cabId, mp) => cabId + '|' + (mp || _mp());
    function _saveCabinetCache(cabId, mp) {
        if (!cabId) return;
        _cabinetStateCache.set(_stKey(cabId, mp), {
            dataCache: { ..._dataCache },
            stockCache: { ..._stockCache },
            financeCache: { key: _financeCache.key, rows: _financeCache.rows, ts: _financeCache.ts },
            metricsCache: new Map(_metricsCache),
            articles: _articlesCab === cabId ? _articles.slice() : null,
            cabTotals: { ..._cabTotals },
        });
    }

    function _restoreCabinetCache(cabId, mp) {
        const snap = _cabinetStateCache.get(_stKey(cabId, mp));
        if (!snap) return false;
        if (snap.articles && snap.articles.length) { _articles = snap.articles.slice(); _articlesCab = cabId; }
        if (snap.cabTotals) _cabTotals = { ...snap.cabTotals };
        _dataCache = { ...snap.dataCache };
        _stockCache = { ...snap.stockCache };
        _financeCache = { key: snap.financeCache.key, rows: snap.financeCache.rows || [], ts: snap.financeCache.ts || 0 };
        _metricsCache = snap.metricsCache ? new Map(snap.metricsCache) : new Map();
        return true;
    }

    function _clearRnpMainUI() {
        const el = document.getElementById('tab-rnp');
        if (!el) return;
        el.innerHTML = '<div class="rnp-first-skel" aria-busy="true">' + (window.NrSk ? window.NrSk.rnp() : '') + '</div>';
    }

    function _hydratePhotoCacheFromArticles() {
        (_articles || []).forEach(a => {
            const u = _isUsablePhotoUrl(a.nm_id, a.photo_url);
            if (u) _photoResolveCache[a.nm_id] = u;
            const gal = a.manual_data?.cached_gallery_urls;
            if (gal && typeof gal === 'object') {
                if (!_photoIndexCache[a.nm_id]) _photoIndexCache[a.nm_id] = {};
                Object.entries(gal).forEach(([idx, url]) => {
                    const norm = _normalizePhotoUrl(url);
                    if (norm) _photoIndexCache[a.nm_id][Number(idx)] = norm;
                });
                const extras = Object.keys(gal).sort((x, y) => Number(x) - Number(y))
                    .map(k => _normalizePhotoUrl(gal[k])).filter(Boolean);
                if (extras.length) _galleryPhotosCache[a.nm_id] = extras;
            }
        });
    }

    async function _persistResolvedPhotos(articles) {
        if (!_db || !_cab || !articles?.length) return;
        const persist = articles
            .map(a => ({ nm_id: a.nm_id, photo_url: _normalizePhotoUrl(_photoResolveCache[a.nm_id]) }))
            .filter(p => p.photo_url);
        if (!persist.length) return;
        await Promise.all(persist.map(p =>
            _db.from('rnp_articles').update({ photo_url: p.photo_url })
                .eq('cabinet_id', _cab).eq('nm_id', p.nm_id)
        ));
        persist.forEach(p => {
            const art = articles.find(a => a.nm_id === p.nm_id);
            if (art) art.photo_url = p.photo_url;
        });
    }

    function _storeCardGalleryExtras(card, id) {
        if (!id || !Array.isArray(card.photos) || card.photos.length < 2) return;
        const extras = [];
        card.photos.forEach((ph, i) => {
            if (i === 0) return;
            let pu = typeof ph === 'string' ? ph : (ph.big || ph.c516x688 || ph.c246x328 || ph.tm);
            pu = _normalizePhotoUrl(pu);
            if (pu) extras.push(pu);
        });
        if (!extras.length) return;
        _galleryPhotosCache[id] = extras;
        if (!_photoIndexCache[id]) _photoIndexCache[id] = {};
        extras.forEach((pu, i) => { _photoIndexCache[id][i + 2] = pu; });
    }

    async function _fetchPhotosViaProxy(nmIds, opts = {}) {
        if (!_callProxy || !nmIds.length) return;
        const now = Date.now();
        const forceGallery = !!opts.forceGallery;
        const slice = [...new Set(nmIds.map(Number).filter(Boolean))].filter(id => {
            // Even if the main photo (index 1) is already resolved/cached, the
            // gallery (index 2+) may never have been fetched for this nmId
            // (e.g. main photo came from a persisted DB value or localStorage
            // from a previous session). Only skip the proxy call entirely once
            // BOTH the main photo is usable AND the gallery has been fetched
            // at least once (or explicitly isn't being requested).
            const needMain = !_isUsablePhotoUrl(id, _photoResolveCache[id]);
            const needGallery = forceGallery && !_galleryPhotosCache[id]?.length && !_galleryFetchAttempted.has(id);
            if (!needMain && !needGallery) return false;
            const last = _photoProxyCooldown[id] || 0;
            return now - last >= PHOTO_PROXY_COOLDOWN_MS;
        }).slice(0, 100);
        if (!slice.length) return;
        slice.forEach(id => {
            _photoProxyCooldown[id] = now;
            if (forceGallery) _galleryFetchAttempted.add(id);
        });

        const stillNeed = new Set(slice);
        try {
            const data = await _callProxyTimed('product_photos', { nmIds: slice }, _cab);
            if (data && typeof data === 'object') {
                const gallery = data._gallery || {};
                Object.entries(data).forEach(([id, url]) => {
                    if (id === '_debug' || id === '_gallery') return;
                    const norm = _normalizePhotoUrl(url);
                    const nmId = Number(id);
                    if (norm && nmId) {
                        _photoResolveCache[nmId] = norm;
                        _markPhotoVerified(nmId, norm);
                        stillNeed.delete(nmId);
                    }
                    const urls = gallery[id];
                    if (Array.isArray(urls) && urls.length > 1) {
                        const extras = urls.slice(1).map(_normalizePhotoUrl).filter(Boolean);
                        if (extras.length) {
                            _galleryPhotosCache[nmId] = extras;
                            if (!_photoIndexCache[nmId]) _photoIndexCache[nmId] = {};
                            extras.forEach((u, i) => { _photoIndexCache[nmId][i + 2] = u; });
                        }
                    }
                });
            }
        } catch (e) { console.warn('[RNP] product_photos:', e.message); }

        if (stillNeed.size) {
            console.info(`[RNP] photos: ${stillNeed.size}/${slice.length} not found on WB`);
        }
        _savePhotoCacheSnapshot();
    }

    function _applyResolvedPhotos(root) {
        const scope = root || document;
        scope.querySelectorAll('img[data-nmid]').forEach(img => {
            const id = Number(img.dataset.nmid);
            const idx = parseInt(img.dataset.photo || '1', 10);
            let url = idx === 1
                ? _normalizePhotoUrl(_photoResolveCache[id])
                : (_normalizePhotoUrl(_photoIndexCache[id]?.[idx])
                    || _normalizePhotoUrl(_galleryPhotosCache[id]?.[idx - 2]));
            if (url && !_photoUrlFitsNm(url, id)) {
                if (idx === 1) delete _photoResolveCache[id];
                url = null;
            }
            if (!url) return;
            const cur = img.getAttribute('src') || '';
            if (cur === url || _normalizePhotoUrl(cur) === url) return;
            const curNm = _nmIdFromPhotoUrl(cur);
            if (curNm && curNm !== id) {
                img.src = url;
                return;
            }
            if (cur && !cur.startsWith('data:') && img.complete && img.naturalWidth > 0) return;
            img.src = url;
        });
    }

    async function _preloadPhotos(articles, opts = {}) {
        if (!articles?.length) return;
        _hydratePhotoCacheFromStorage();
        _hydratePhotoCacheFromArticles();
        _applyResolvedPhotos();
        if (opts.cacheOnly || _photosCacheReady(articles)) {
            _savePhotoCacheSnapshot(articles);
            return;
        }
        const missing = articles.filter(a => !_cachedPhotoUrl(a, 1)).map(a => a.nm_id);
        if (missing.length) await _fetchPhotosViaProxy(missing);
        await _persistResolvedPhotos(articles);
        _savePhotoCacheSnapshot(articles);
        _applyResolvedPhotos();
    }

    async function _preloadPhotosBackground(articles) {
        if (!articles?.length || _photosCacheReady(articles)) return;
        try { await _preloadPhotos(articles); } catch (e) { console.warn('[RNP] photo preload:', e.message); }
    }

    async function _preloadGalleryPhotos(nmId) {
        if (_galleryPhotosCache[nmId]?.length) return;
        const art = _articles.find(a => a.nm_id === nmId);
        if (art?.manual_data?.cached_gallery_urls) {
            _hydratePhotoCacheFromArticles();
            if (_galleryPhotosCache[nmId]?.length) return;
        }
        await _fetchPhotosViaProxy([nmId], { forceGallery: true });
    }

    async function _ensurePhoto(art) {
        if (!art?.nm_id) return;
        const cached = _cachedPhotoUrl(art, 1);
        if (cached) {
            art.photo_url = cached;
            _photoResolveCache[art.nm_id] = cached;
            return;
        }
        await _fetchPhotosViaProxy([art.nm_id]);
        if (_photoResolveCache[art.nm_id]) {
            art.photo_url = _photoResolveCache[art.nm_id];
            await _persistResolvedPhotos([art]);
        }
    }

    // «big» → превью (tm / c246x328 / c516x688) на том же CDN; для других адресов возвращает null
    function _sizedPhotoUrl(url, size) {
        if (!url || !/^(?:tm|c246x328|c516x688)$/.test(String(size || ''))) return null;
        return /\/images\/big\//.test(url) ? String(url).replace('/images/big/', '/images/' + size + '/') : null;
    }

    function _imgHtml(art, className, size = 'c516x688', extraStyle = '', photoIndex = 1, eager = false) {
        const nmId = art.nm_id;
        const idx = Math.max(1, photoIndex || 1);
        const cached = _cachedPhotoUrl(art, idx);
        const guess = (!cached && idx === 1) ? _wbPhotoUrl(nmId, size.includes('c') ? size : 'c246x328') : null;
        // В карточке WB сохранён «big» (около 170 КБ); для мелких плиток и иконок берём превью нужного размера, иначе РНП тянет десятки мегабайт и тормозит
        const sized = _sizedPhotoUrl(cached, size);
        const src = sized || cached || guess || _PHOTO_PLACEHOLDER;
        const cls = className ? ` class="${className}"` : '';
        const sty = extraStyle ? ` style="${extraStyle}"` : '';
        const loading = eager ? 'eager' : 'lazy';
        const errAttr = (!cached && idx === 1)
            ? ` onerror="RNP.imgFallback(this)"`
            : (sized ? ` onerror="this.onerror=null;this.src='${cached}'"` : '');
        return `<img${cls}${sty} src="${src}" referrerpolicy="no-referrer" loading="${loading}" alt="" data-nmid="${nmId}" data-photo="${idx}"${errAttr}>`;
    }

    function imgFallback(img) {
        if (img.dataset.done === '1') return;
        const nmId = Number(img.dataset.nmid);
        const art = _articles.find(a => a.nm_id == nmId);
        if (!nmId || !_callProxy || _photoProxyPending.has(nmId)) {
            img.dataset.done = '1';
            img.onerror = null;
            img.src = art ? _photoLetterPlaceholder(art) : _PHOTO_PLACEHOLDER;
            return;
        }
        const last = _photoProxyCooldown[nmId] || 0;
        if (Date.now() - last < PHOTO_PROXY_COOLDOWN_MS && !_photoResolveCache[nmId]) {
            img.dataset.done = '1';
            img.onerror = null;
            img.src = art ? _photoLetterPlaceholder(art) : _PHOTO_PLACEHOLDER;
            return;
        }
        img.dataset.done = '1';
        img.onerror = null;
        _photoProxyPending.add(nmId);
        _fetchPhotosViaProxy([nmId]).then(() => {
            const photoIdx = parseInt(img.dataset.photo || '1', 10);
            const url = photoIdx === 1
                ? _normalizePhotoUrl(_photoResolveCache[nmId])
                : _normalizePhotoUrl(_photoIndexCache[nmId]?.[photoIdx]);
            if (url) {
                img.src = url;
                img.classList.remove('rnp-photo-fail');
                const art = _articles.find(a => a.nm_id == nmId);
                if (art && photoIdx === 1) {
                    art.photo_url = url;
                    _persistResolvedPhotos([art]).catch(() => {});
                }
                _applyResolvedPhotos();
            } else {
                img.src = art ? _photoLetterPlaceholder(art) : _PHOTO_PLACEHOLDER;
            }
        }).catch(() => {
            img.src = art ? _photoLetterPlaceholder(art) : _PHOTO_PLACEHOLDER;
        }).finally(() => _photoProxyPending.delete(nmId));
    }

    // legacy stubs — basket URL builder for WB CDN
    function _photoMeta(nmId) {
        const n = Number(nmId);
        const vol = Math.floor(n / 100000);
        const part = Math.floor(n / 1000);
        const basket = _basketNum(vol);
        return { vol, part, basket, basketStr: String(basket).padStart(2, '0') };
    }
    function _photoUrls() { return []; }
    function _photoUrl() { return ''; }
    async function _resolveBasketProbe() { return 1; }
    async function _resolvePhotoUrl(nmId) {
        if (_photoResolveCache[nmId]) return _photoResolveCache[nmId];
        await _fetchPhotosViaProxy([nmId]);
        return _photoResolveCache[nmId] || null;
    }
    async function _fetchCardPhotosBatch(nmIds) { await _fetchPhotosViaProxy(nmIds); }
    async function _fetchCardPhoto(nmId) { await _fetchPhotosViaProxy([nmId]); return _photoResolveCache[nmId] || null; }

    // ─── SETTINGS ─────────────────────────────────────────────────────────────
    // Свои названия групп: { «название из WB / категория»: «своё название» }.
    function _normGroupNames(raw) {
        const out = {};
        if (raw && typeof raw === 'object') {
            Object.keys(raw).slice(0, 500).forEach(k => {
                const key = String(k || '').trim(), val = String(raw[k] == null ? '' : raw[k]).trim().slice(0, 120);
                if (key && val && val !== key) out[key] = val;
            });
        }
        return out;
    }

    // Порядок групп (по показанным названиям) и артикулов (nm_id подряд): общий для всех устройств.
    function _normGroupOrder(raw) {
        return Array.isArray(raw) ? [...new Set(raw.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 500) : [];
    }
    function _normArtOrder(raw) {
        return Array.isArray(raw) ? [...new Set(raw.map(x => Number(x)).filter(n => Number.isFinite(n) && n > 0))].slice(0, 5000) : [];
    }

    function _normalizeOptions(raw) {
        const o = raw && typeof raw === 'object' ? raw : {};
        return {
            usdRate: Number(o.usdRate) > 0 ? Number(o.usdRate) : 87.5,
            defaultPlanPeriod: o.defaultPlanPeriod === 'month' ? 'month' : 'week',
            monthFrom: Math.min(12, Math.max(1, parseInt(o.monthFrom, 10) || 6)),
            monthTo: Math.min(12, Math.max(1, parseInt(o.monthTo, 10) || 12)),
            showGiveaways: o.showGiveaways !== false,
            showCompetitor: o.showCompetitor !== false,
            taxPct: Math.min(60, Math.max(0, Number(o.taxPct) || 0)),
            taxOn: o.taxOn === true,
            taxFrom: NrTax.iso(o.taxFrom),
            taxTo: NrTax.iso(o.taxTo),
            hiddenGroups: Array.isArray(o.hiddenGroups)
                ? [...new Set(o.hiddenGroups.map(s => String(s || '').trim()).filter(Boolean))]
                : [],
            groupNames: _normGroupNames(o.groupNames),
            groupOrder: _normGroupOrder(o.groupOrder),
            artOrder: _normArtOrder(o.artOrder),
            wbGroups: o.wbGroups === true,
            responsibles: Array.isArray(o.responsibles) ? [...new Set(o.responsibles.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 20) : [],
        };
    }

    // Налог: % от «К выводу» за каждый день, пока действует по датам (nr-tax.js). Одна ставка на кабинет, WB и Ozon одинаково.
    function _taxOf(date, out) { return NrTax.at(NrTax.rule(_settings), date) / 100 * (Number(out) || 0); }
    function _taxTell() { try { document.dispatchEvent(new CustomEvent('nr-tax', { detail: NrTax.rule(_settings) })); } catch (e) { /* дашборд перечитает сам */ } }
    /** «К выводу» дня до налога и ФФ по строке артикула (сом). */
    function _outDay(r, nm) { return ((Number(r.to_transfer) || 0) - (Number(r.delivery_sum) || 0) - (Number(r.storage_sum) || 0) - (Number(r.penalty_sum) || 0) - (Number(r.deduction_sum) || 0) - (Number(r.acceptance_sum) || 0)) * _rateFor(r.date, r) - _adCut(r, nm); }
    async function setTaxOn(on) {
        _settings.taxOn = !!on;
        _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null;
        _taxTell();
        try { await _saveSettings({ options: { taxOn: !!on } }); } catch (e) { console.warn('[RNP] налог:', e.message || e); }
        try { _renderActiveTable(); } catch (e) { /* таблица обновится при следующем открытии */ }
    }
    async function setTaxDate(key, v) {
        const k = key === 'taxTo' ? 'taxTo' : 'taxFrom';
        _settings[k] = NrTax.iso(v);
        _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null;
        _taxTell();
        try { await _saveSettings({ options: { [k]: _settings[k] } }); } catch (e) { console.warn('[RNP] налог:', e.message || e); }
        try { _renderActiveTable(); } catch (e) { /* таблица обновится при следующем открытии */ }
    }
    async function setTaxPct(v) {
        const n = Math.min(60, Math.max(0, parseFloat(String(v).replace(',', '.')) || 0));
        _settings.taxPct = n;
        _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null;
        _taxTell();
        try { await _saveSettings({ options: { taxPct: n } }); } catch (e) { console.warn('[RNP] налог:', e.message || e); }
        try { _renderActiveTable(); } catch (e) { /* таблица обновится при следующем открытии */ }
    }

    // ─── Настройки РНП → Подсветка таблицы ───────────────────────────────────────
    const _HEAT_SAMPLE = [
        { key: 'organic_imp_pct',  label: 'Органика переходов %', dir: 'high', vals: [83.3, 80.6, 95.8, 99.9, 77.7, 95.4, 88.5, 94.8] },
        { key: 'buyout_fin_pct',   label: 'Процент выкупа %',     dir: 'high', vals: [38.5, 30.4, 44.4, 45.5, 64.7, 26.7, 61.5, 62.5] },
        { key: 'drr_pct',          label: 'ДРР %',                dir: 'low',  vals: [2.0, 2.4, 3.3, 4.8, 8.4, 1.8, 5.2, 0.8] },
        { key: 'margin_pct',       label: 'Маржинальность %',     dir: 'high', vals: [42.7, 46.5, 41.7, 56.9, 66.5, -25.6, 48.3, 29.9] },
    ];
    const _HEAT_DAYS = ['01.11', '02.11', '03.11', '04.11', '05.11', '06.11', '07.11', '08.11'];
    const _heatFmt = v => v.toFixed(1).replace('.', ',') + '%';

    function _heatPreviewHtml() {
        const rows = _HEAT_SAMPLE.map(r => {
            const f = _heatSeriesTones(r.vals.filter(v => v > -20), r.dir); // выброс в шкалу не входит
            const rule = _heat.mode === 'thr' ? _heatRule(r.key) : null;
            let prev = null;
            const tds = r.vals.map(v => {
                let t = f ? f(v) : { k: 0, a: 0, role: '' };
                if (v <= -20) t = { k: -1, a: 0.62, role: 'neg' };
                if (rule) t.role = _heatByRule(rule, v);
                const ht = _heatCellAttrs(t);
                let tr = '';
                if (ht.attrs && prev != null && prev !== v) { const up = v > prev; tr = ` data-ht="${up ? 'u' : 'd'}${(up === (r.dir === 'high')) ? 'g' : 'b'}"`; }
                prev = v;
                const txt = _heatFmt(v);
                return `<td${ht.attrs}${tr}${ht.style ? ` style="${ht.style}"` : ''}>${ht.attrs ? `<span class="rnp-hvs">${txt}</span>` : txt}</td>`;
            }).join('');
            return `<tr><td class="rnp-ht-nm">${r.label}</td>${tds}</tr>`;
        }).join('');
        return `<table class="rnp-ht-prev"><thead><tr><th></th>${_HEAT_DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
    }

    function _heatTileSample(id) {
        const cell = (txt, k, role, tr) => {
            const ht = _heatCellAttrs({ k, a: 0.6, role });
            return `<td${ht.attrs}${tr ? ` data-ht="${tr}"` : ''}${ht.style ? ` style="${ht.style}"` : ''}>${ht.attrs ? `<span class="rnp-hvs">${txt}</span>` : txt}</td>`;
        };
        return `<table class="rnp-ht-prev rnp-ht-mini" data-rnp-heat-demo="${id}"><tr>${cell('64,7%', 0.9, 'pos', 'ug')}${cell('45,5%', 0, '')}${cell('26,7%', -0.9, 'neg', 'db')}</tr></table>`;
    }

    function _heatSwitch(key, on, label, hint) {
        return `<div class="rnp-ht-row"><div><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</div>
          <button type="button" class="rnp-ht-sw${on ? ' is-on' : ''}" role="switch" aria-checked="${on}" onclick="RNP.heatSet('${key}', ${!on})"><i></i></button></div>`;
    }

    function _settingsHeatHtml() {
        const tiles = HEAT_STYLES.map(([id, name, sub]) =>
            `<button type="button" class="rnp-ht-tile${_heat.style === id ? ' is-on' : ''}" data-heat-style="${id}" onclick="RNP.heatSet('style','${id}')">${_heatTileSample(id)}<b>${name}</b><small>${sub}</small></button>`).join('');
        const rules = HEAT_RULES.map(def => {
            const r = _heat.rules[def.key];
            const g = def.dir === 'low' ? 'до' : 'от', b = def.dir === 'low' ? 'от' : 'до';
            return `<tr class="${r.on ? '' : 'is-off'}"><td class="rnp-ht-rn">${def.label}</td><td><span class="rnp-ht-dir">${def.dir === 'low' ? 'меньше' : 'больше'}</span></td>
              <td><label class="rnp-ht-th pos">${g}<input type="number" step="any" value="${r.good}" onchange="RNP.heatRule('${def.key}','good',this.value)" aria-label="Хорошо ${def.label}"></label></td>
              <td><label class="rnp-ht-th neg">${b}<input type="number" step="any" value="${r.bad}" onchange="RNP.heatRule('${def.key}','bad',this.value)" aria-label="Плохо ${def.label}"></label></td>
              <td><button type="button" class="rnp-ht-sw${r.on ? ' is-on' : ''}" role="switch" aria-checked="${r.on}" onclick="RNP.heatRule('${def.key}','on',${!r.on})"><i></i></button></td></tr>`;
        }).join('');
        return `<section id="rnp-heat-sec" class="rnp-ht">
          <div class="rnp-ht-head"><h4>Подсветка таблицы</h4><span class="rnp-ht-live">меняется сразу</span></div>
          <p class="rnp-ht-sub">Выберите стиль и правила: таблица РНП обновляется сразу, без кнопки «Сохранить». Настройка запоминается в этом браузере.</p>
          <div class="rnp-ht-cols">
            <div class="rnp-ht-card"><div class="rnp-ht-lbl">Стиль подсветки</div><div class="rnp-ht-grid">${tiles}</div></div>
            <div class="rnp-ht-col">
              <div class="rnp-ht-card"><div class="rnp-ht-lbl">Предпросмотр, 01–08.11</div><div class="rnp-ht-scroll">${_heatPreviewHtml()}</div></div>
              <div class="rnp-ht-card"><div class="rnp-ht-lbl">Шрифт</div>
                <div class="rnp-ht-fonts" role="group" aria-label="Шрифт таблицы">${HEAT_FONTS.map(([id, name, smp]) => `<button type="button" class="rnp-ht-font${_heat.font === id ? ' is-on' : ''}" data-heat-font="${id}" onclick="RNP.heatSet('font','${id}')"><span class="rnp-ht-fs">${smp}</span><b>${name}</b></button>`).join('')}</div>
                <div class="rnp-ht-seg" role="group" aria-label="Размер цифр">${[[0, 'Обычный'], [1, 'Крупнее'], [2, 'Ещё крупнее']].map(([v, n]) => `<button type="button" class="${(_heat.fs || 0) === v ? 'is-on' : ''}" data-heat-fs="${v}" onclick="RNP.heatSet('fs',${v})">${n}</button>`).join('')}</div>
                ${_heatSwitch('bn', _heat.bn, 'Жирные названия метрик', 'Органика переходов, ДРР, Маржинальность…')}
                ${_heatSwitch('bv', _heat.bv, 'Жирные цифры', 'вес 800 вместо 600')}
                ${_heatSwitch('cap', _heat.cap, 'Названия капсом', 'только подписи строк')}
              </div>
            </div>
          </div>
          <div class="rnp-ht-card"><div class="rnp-ht-lbl rnp-ht-lbl-row"><span>Условное форматирование</span><button type="button" class="rnp-ht-link" onclick="RNP.heatReset()">Сбросить к стандартным</button></div>
            <div class="rnp-ht-seg" role="group" aria-label="Режим">
              <button type="button" class="${_heat.mode === 'auto' ? 'is-on' : ''}" onclick="RNP.heatSet('mode','auto')">Авто: лучший и худший в строке</button>
              <button type="button" class="${_heat.mode === 'thr' ? 'is-on' : ''}" onclick="RNP.heatSet('mode','thr')">По порогам</button>
            </div>
            <div class="rnp-ht-scroll"><table class="rnp-ht-rules"><thead><tr><th>Метрика</th><th>Лучше когда</th><th>Хорошо</th><th>Плохо</th><th>Вкл</th></tr></thead><tbody>${rules}</tbody></table></div>
            <p class="rnp-ht-note">${_heat.mode === 'thr' ? 'Пороги работают для включённых метрик, остальные подсвечиваются автоматически.' : 'В режиме «Авто» пороги не используются: подсвечиваются лучший и худший день в строке.'}</p>
          </div>
        </section>`;
    }

    function _heatRepaintSection() {
        const sec = document.getElementById('rnp-heat-sec');
        if (!sec) return;
        const sy = (sec.closest('.rnp-settings-page, .rnp-settings-scroll, #rnp-settings-host') || {}).scrollTop;
        const tmp = document.createElement('div');
        tmp.innerHTML = _settingsHeatHtml();
        sec.replaceWith(tmp.firstElementChild);
        const sc = (document.getElementById('rnp-heat-sec') || {}).closest && document.getElementById('rnp-heat-sec').closest('.rnp-settings-page, .rnp-settings-scroll, #rnp-settings-host');
        if (sc && sy) sc.scrollTop = sy;
    }
    // Пересчёт таблицы нужен только когда меняется то, что считает тона (режим, пороги); стиль и шрифт меняет CSS.
    function _heatRerenderTable() {
        try { if (document.querySelector('#tab-rnp .rnp-sheet-table')) Promise.resolve(_renderActiveTable()).catch(() => {}); } catch (e) {}
    }
    function heatSet(key, val) {
        if (key === 'style') { if (!HEAT_STYLES.some(x => x[0] === val)) return; _heat.style = val; }
        else if (key === 'mode') { if (val !== 'auto' && val !== 'thr') return; if (_heat.mode === val) return; _heat.mode = val; }
        else if (key === 'font') { if (!HEAT_FONTS.some(x => x[0] === val)) return; _heat.font = val; }
        else if (key === 'fs') { if (![0, 1, 2].includes(Number(val))) return; _heat.fs = Number(val); }
        else if (key === 'bn' || key === 'bv' || key === 'cap') _heat[key] = !!val;
        else return;
        _heatSave(); _heatApplyRoot(); _heatRepaintSection();
        if (key === 'mode') _heatRerenderTable();
        else if (key === 'font' || key === 'fs') _applyDayColW(); // шрифт и размер меняют ширину колонок дня
    }
    function heatRule(key, field, val) {
        const r = _heat.rules[key];
        if (!r) return;
        if (field === 'on') r.on = !!val;
        else if ((field === 'good' || field === 'bad') && Number.isFinite(Number(val)) && String(val).trim() !== '') r[field] = Number(val);
        else return;
        _heatSave(); _heatRepaintSection();
        if (_heat.mode === 'thr') _heatRerenderTable();
    }
    function heatReset() {
        _heat = _heatDefaults(); _heatSave(); _heatApplyRoot(); _heatRepaintSection(); _heatRerenderTable();
    }

    function _settingsTaxHtml() {
        return `<div class="widget-card p-5 rnp-settings-tax">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <div><h3 class="font-semibold" style="color:var(--text-primary)">Налог</h3>
              <p class="text-xs leading-snug" style="color:var(--text-muted);max-width:520px">Процент от суммы «К выводу» за каждый день, одинаково для WB и Ozon. Вне этих дат налог 0. Дата пустая: без ограничения.</p></div>
            <label class="flex items-center gap-2 text-sm" style="color:var(--text-primary)"><input id="rnp-tax-on" type="checkbox" ${_settings.taxOn === true ? 'checked' : ''} onchange="RNP.setTaxOn(this.checked)"> Показывать в РНП</label>
            <label class="flex items-center gap-2 text-sm" style="color:var(--text-primary)">Налог, %
              <input id="rnp-tax-pct" type="number" min="0" max="60" step="0.01" value="${_settings.taxPct || ''}" placeholder="0" class="ui-input" style="width:90px" onchange="RNP.setTaxPct(this.value)"></label>
            <label class="flex items-center gap-2 text-sm" style="color:var(--text-primary)">С <input id="rnp-tax-from" type="date" value="${_settings.taxFrom || ''}" class="ui-input" onchange="RNP.setTaxDate('taxFrom', this.value)"></label>
            <label class="flex items-center gap-2 text-sm" style="color:var(--text-primary)">По <input id="rnp-tax-to" type="date" value="${_settings.taxTo || ''}" class="ui-input" onchange="RNP.setTaxDate('taxTo', this.value)"></label>
          </div></div>`;
    }

    function _settingsOptions() {
        return {
            usdRate: _settings.usdRate,
            defaultPlanPeriod: _settings.defaultPlanPeriod,
            monthFrom: _settings.monthFrom,
            monthTo: _settings.monthTo,
            showGiveaways: _settings.showGiveaways,
            showCompetitor: _settings.showCompetitor,
            taxPct: Math.min(60, Math.max(0, Number(_settings.taxPct) || 0)),
            taxOn: _settings.taxOn === true,
            taxFrom: _settings.taxFrom || '',
            taxTo: _settings.taxTo || '',
            responsibles: Array.isArray(_settings.responsibles) ? _settings.responsibles : [],
            hiddenGroups: _hiddenGroupList(),
            groupNames: _normGroupNames(_settings.groupNames),
            groupOrder: _normGroupOrder(_settings.groupOrder),
            artOrder: _normArtOrder(_settings.artOrder),
            wbGroups: _settings.wbGroups === true,
        };
    }

    function _hiddenGroupList() {
        return Array.isArray(_settings.hiddenGroups) ? _settings.hiddenGroups.filter(Boolean) : [];
    }

    function _isGroupHidden(cat) {
        return _hiddenGroupList().includes(cat);
    }

    function _rnpVisibleArticles(list) {
        const src = list || _cabArticles();
        return src.filter(a => a.is_active && !a.manual_data?.rnp_hidden && !_isGroupHidden(_articleCategory(a)));
    }

    function _ensureActiveVisible() {
        if (_activeNm === SUMMARY_TAB || _activeNm === GENERAL_TAB || _activeNm === BYART_TAB || _activeNm === LOGI_TAB || _activeNm == null) return;
        const art = _cabArticles().find(a => a.nm_id == _activeNm);
        if (!art || !art.is_active || art.manual_data?.rnp_hidden || _isGroupHidden(_articleCategory(art))) {
            _activeNm = GENERAL_TAB;
            _writeSavedActiveNm();
        }
    }

    function _sellerArticle(art) {
        const sa = String(art?.manual_data?.seller_article || art?.manual_data?.sa_name || '').trim();
        if (sa) return sa;
        const name = String(art?.name || '').trim();
        if (name && !/^артикул\s+\d+$/i.test(name)) return name;
        return String(art?.nm_id || '—');
    }

    function _extractSellerArticle(d) {
        if (!d || typeof d !== 'object') return '';
        const keys = ['supplierArticle', 'supplier_article', 'sa_name', 'vendorCode', 'vendor_code', 'supplierVendorCode', 'article'];
        for (const k of keys) {
            const v = d[k];
            if (v != null && String(v).trim()) return String(v).trim();
        }
        return '';
    }

    const _sellerArticleCache = new Map(); // cabId -> { ts, map: Map<nmId, sa> }
    const SELLER_ARTICLE_CACHE_MS = 6 * 60 * 60 * 1000;

    async function _fetchSellerArticlesFromContentApi(nmIds) {
        const map = new Map();
        const ids = [...new Set(nmIds.map(Number).filter(Boolean))];
        if (!ids.length) return map;
        const cacheHit = _sellerArticleCache.get(_cab);
        if (cacheHit && Date.now() - cacheHit.ts < SELLER_ARTICLE_CACHE_MS) {
            ids.forEach(id => { if (cacheHit.map.has(id)) map.set(id, cacheHit.map.get(id)); });
            if (map.size === ids.length) return map;
        }
        if (!_callProxy) return map;
        for (let i = 0; i < ids.length; i += 100) {
            const chunk = ids.slice(i, i + 100);
            try {
                const resp = await _callProxyTimed('content_cards', { nmIds: chunk, limit: chunk.length }, _cab);
                const cards = resp?.cards || resp?.data?.cards || [];
                cards.forEach(card => {
                    const id = Number(card.nmID || card.nmId);
                    const sa = _extractSellerArticle(card);
                    if (id && sa) map.set(id, sa);
                });
            } catch (e) { console.warn('[RNP] content_cards seller:', e.message); }
        }
        if (map.size) {
            const prev = (_sellerArticleCache.get(_cab) || { ts: 0, map: new Map() }).map;
            map.forEach((v, k) => prev.set(k, v));
            _sellerArticleCache.set(_cab, { ts: Date.now(), map: prev });
        }
        return map;
    }

    function _orderSellerArticle(order) {
        return _extractSellerArticle(order?.data) || _extractSellerArticle(order);
    }

    async function _fetchSellerArticlesFromCards(nmIds) {
        return _fetchSellerArticlesFromContentApi(nmIds);
    }

    async function _backfillSellerArticlesFromDb() {
        if (!_cab || !_articles.length) return;
        const map = new Map();
        const nmIds = _articles.map(a => a.nm_id);

        const contentMap = await _fetchSellerArticlesFromContentApi(nmIds);
        contentMap.forEach((sa, id) => map.set(id, sa));

        const missing = _articles.filter(a => !map.has(Number(a.nm_id))).map(a => a.nm_id);
        if (missing.length) {
            const cardMap = await _fetchSellerArticlesFromCards(missing);
            cardMap.forEach((sa, id) => map.set(id, sa));
        }

        for (const art of _articles) {
            const sa = map.get(Number(art.nm_id));
            if (!sa) continue;
            if (art.manual_data?.seller_article === sa && art.name === sa) continue;
            const md = { ...(art.manual_data || {}), seller_article: sa };
            await _updateArticle(art.nm_id, { manual_data: md, name: sa });
        }
    }

    // Строка «Комиссия после баллов» убрана по просьбе владельца 23 ноября 2026: баллы за скидки на деньги периода не влияют (баланс Ozon сходится без них),
    // показывается обычная «Комиссия». Флаг остаётся выключенным, код строки сохранён на случай возврата.
    let _ozHasComp = false;
    // Для Ozon нет СПП, раздач, обработки товара, логистики до ПВЗ и баланса WB по строкам
    const _OZ_HIDE = new Set(['acquiring_sum', 'ad_basket', 'spp_pct', 'giveaways', 'acceptance_sum', 'log_to_pvz_avg', 'logistics_pct', 'wb_balance', 'wb_for_withdraw']);
    let _ffShow = false;      // ползунок «Показывать в РНП» в разделе ФФ
    let _ffExtra = {};        // доп. услуги ФФ по дням (₽)
    /** Название блока: «Баланс WB» в режиме Ozon читается как «Баланс Ozon». */
    function _secLabel(sec) { return sec.id === 'balance' && _mp() === 'ozon' ? 'Баланс Ozon' : sec.label; }
    const _opxOn = () => !!window.NrFinRep && document.documentElement.classList.contains('nr-fr');
    /** Расходы за столбец: артикул, выбранная группа или весь кабинет. В «По артикулам» у каждого столбца свой артикул. */
    function _opxSum(art, col) {
        const ds = col.byArt || col.type !== 'day' ? (col.dates || []) : [col.colKey];
        if (!ds.length) return 0;
        return window.NrFinRep.sum(ds[0], ds[ds.length - 1], _opxNm(art, col));
    }
    function _opxNm(art, col) { return col.byArt && !col.isTotalCol ? col.art.nm_id : art.nm_id > 0 ? art.nm_id : (art.nm_id === -2 || _activeGroup) ? _rnpVisibleArticles().filter(a => !_activeGroup || _inGroup(a, _activeGroup)).map(a => a.nm_id) : null; }
    function _opxSplit(art, col) {
        const ds = col.byArt || col.type !== 'day' ? (col.dates || []) : [col.colKey];
        return ds.length ? window.NrFinRep.split(ds[0], ds[ds.length - 1], _opxNm(art, col)) : { own: {}, shared: 0 };
    }
    /** Под «Операционными расходами»: куда ушло, по статьям и по дням. У группы и артикула ниже общие расходы кабинета: видно, но из их прибыли не вычтено. */
    function _opxRows(art, cols, firstDayIdx) {
        const by = cols.map(c => c.isFuture ? { own: {}, shared: 0 } : _opxSplit(art, c)), tot = {};
        by.forEach(x => Object.keys(x.own).forEach(k => { tot[k] = Math.max(tot[k] || 0, x.own[k]); }));
        const line = (label, get, cls, hint) => `<tr class="rnp-row-split-sub rnp-opx-sub${cls}"><td class="rnp-metric-col rnp-metric-sub"${hint ? ` title="${hint}"` : ''}>${label.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';')}</td><td class="rnp-spark-col"></td>${cols.map((col, ci) => {
            const st = _stickyDataAttrs(ci, cols), day = col.type === 'day', v = get(by[ci]);
            return `<td class="${[day ? 'rnp-day-col' : col.type === 'month' ? 'rnp-month-col' : 'rnp-data-col', col.isToday || col.isCurrent ? 'rnp-cell-today' : '', ci === firstDayIdx ? 'rnp-cell-month-start' : '', col.isFuture ? 'rnp-cell-future' : '', col.type === 'week' ? 'rnp-cell-week' : '', col.type === 'total' ? 'rnp-cell-total' : '', 'rnp-cell-split-sub', col.isPeriodCol ? 'rnp-cell-period' : ''].filter(Boolean).join(' ')}${st.cls}"${st.style ? ` style="${st.style}"` : ''}>${v ? _fitNum(_fmt(v, 'som')) : ''}</td>`;
        }).join('')}</tr>`;
        return Object.keys(tot).sort((a, b) => tot[b] - tot[a]).map(k => line(k, x => x.own[k], '')).join('')
            + (by.some(x => x.shared) ? line('Общие на кабинет', x => x.shared, ' rnp-opx-all', 'Записаны на весь кабинет, из прибыли этой группы не вычтены') : '');
    }
    function openExpense(nm, d) {
        const a = nm > 0 ? _articles.find(x => x.nm_id == nm) : null;
        window.NrFinRep.dialog(a ? { cat: 'art', nm: a.nm_id, name: a.name, a: d, b: d } : { a: d, b: d });
    }
    function openFinRep() { if (typeof showTab === 'function') showTab('rnp-finrep'); }
    let _opxCab = null;
    function _opxLoad() { if (_opxOn() && _cab && _opxCab !== _cab) { _opxCab = _cab; window.NrFinRep.load(_cab).catch(() => { _opxCab = null; }); } }
    document.addEventListener('nr-expenses', () => { if (document.querySelector('#tab-rnp.active') && _mp() !== 'ozon') _renderActiveTable().catch(() => {}); });
    const _PER_UNIT_KEYS = new Set(['net_payout_unit', 'log_per_unit', 'storage_per_unit', 'ad_per_unit', 'ff_per_unit']);
    function _sectionRows(sec, art) {
        return sec.rows.filter(m => {
            if (_mp() === 'ozon' && _OZ_HIDE.has(m.key)) return false;
            if (m.cabinetOnly && art && art.nm_id !== -1) return false;
            if (m.key === 'acceptance_sum' && (!art || art.nm_id === -1)) return false; // в «Общем» приёмка внутри «Прочих удержаний»
            if (m.articleOnly && art && art.nm_id === -1) return false;
            if (m.expense && !(_mp() !== 'ozon' && _opxOn())) return false;
            if (m.ozonOnly && _mp() === 'wb') return false;
            if (m.ozOnly && _mp() !== 'ozon') return false;
            if (m.key === 'comm_after' && !(_mp() === 'ozon' && _ozHasComp)) return false;
            // «Комиссия %» спрятана: раскрывается нажатием на «Комиссия» (макет владельца, 30 ноября 2026)
            // «Эквайринг %» и строки «на единицу» спрятаны: раскрываются нажатием на «Эквайринг» и «К выводу» (от владельца, 30 ноября 2026)
            if (m.key === 'acq_pct' && !_splitOpen.has('acq_pct')) return false;
            if (_PER_UNIT_KEYS.has(m.key) && !_splitOpen.has('unit_rows')) return false;
            if (m.key === 'comm_pct_real' && !(_splitOpen.has('comm_pct') || (_mp() === 'ozon' && _splitOpen.has('comm_after')))) return false;
            if (m.key === 'wb_commission' && _mp() === 'ozon' && _ozHasComp) return false;
            if (m.key === 'ff_sum' && (!_ffShow || _mp() === 'ozon')) return false;
            if (m.key === 'ff_per_unit' && (!_ffShow || _mp() === 'ozon')) return false;
            if (m.key === 'tax_sum' && !(_extRange ? NrTax.any(NrTax.rule(_settings), _extRange.from, _extRange.to) : NrTax.rule(_settings))) return false; // в даты без налога строки нет
            if (m.key === 'giveaways' && !_settings.showGiveaways) return false;
            if (m.competitor && !_settings.showCompetitor) return false;
            return true;
        });
    }

    function _sortBySeller(a, b) {
        return _sellerArticle(a).localeCompare(_sellerArticle(b), 'ru', { sensitivity: 'base' });
    }

    function _otherCostsUnit(art) {
        if (!art) return 0;
        if (art.other_costs_unit != null && art.other_costs_unit !== '') return Number(art.other_costs_unit) || 0;
        return Number(art.other_costs) || 0;
    }

    function _otherCostsField(art) {
        if (art && Object.prototype.hasOwnProperty.call(art, 'other_costs_unit')) return 'other_costs_unit';
        if (art && Object.prototype.hasOwnProperty.call(art, 'other_costs')) return 'other_costs';
        return 'other_costs_unit';
    }

    // Группы как в карточке WB: артикулы с общим imtID (склеенные цвета) — одна группа, название — заголовок карточки.
    // Включаются сами, когда у артикулов кабинета заполнен imt_id (после синхронизации с WB).
    let _wbGroupSrc = null, _wbGroupMap = new Map(), _wbOn = false;
    function _wbGroupLabels() {
        if (_wbGroupSrc === _articles) return _wbGroupMap;
        _wbGroupSrc = _articles;
        const by = new Map();
        (_articles || []).forEach(a => {
            const imt = Number(a.imt_id) || 0;
            if (!imt) return;
            if (!by.has(imt)) by.set(imt, []);
            by.get(imt).push(a);
        });
        const used = new Map();
        _wbGroupMap = new Map();
        _wbOn = by.size > 0;
        [...by.entries()].filter(([, l]) => l.length > 1).sort((x, y) => x[0] - y[0]).forEach(([imt, l]) => {
            const first = l.find(a => String(a.card_title || '').trim()) || l[0];
            let label = String(first.card_title || '').trim() || String(first.subject_name || '').trim() || ('Карточка ' + imt);
            const n = (used.get(label) || 0) + 1;
            used.set(label, n);
            if (n > 1) label += ' ·' + n;
            l.forEach(a => _wbGroupMap.set(a.nm_id, label));
        });
        return _wbGroupMap;
    }
    function _wbGroupsOn() { _wbGroupLabels(); return _wbOn; }
    function _baseCategory(a) {
        if (Number(a.nm_id) >= 8e9) return (a.category || '').trim() || UNCATEGORIZED; // артикулы Ozon: свои группы, не склейки WB
        if (_wbGroupsOn()) return _wbGroupLabels().get(a.nm_id) || UNCATEGORIZED;
        return (a.category || '').trim() || UNCATEGORIZED;
    }
    function _articleCategory(a) {
        const base = _baseCategory(a);
        const al = _settings.groupNames && _settings.groupNames[base];
        return al || base;
    }
    // Название группы в WB (или категория) по тому, что показано в РНП.
    function _origGroupName(shown) {
        const m = _settings.groupNames || {};
        const k = Object.keys(m).find(key => m[key] === shown);
        return k || shown;
    }
    function _groupByCategory(list) {
        const groups = new Map();
        const artIdx = new Map(_normArtOrder(_settings.artOrder).map((n, i) => [n, i]));
        const byOrder = (a, b) => {
            const ia = artIdx.has(Number(a.nm_id)) ? artIdx.get(Number(a.nm_id)) : Infinity;
            const ib = artIdx.has(Number(b.nm_id)) ? artIdx.get(Number(b.nm_id)) : Infinity;
            if (ia !== ib) return ia === Infinity ? 1 : ib === Infinity ? -1 : ia - ib;
            return _sortBySeller(a, b);
        };
        list.slice().sort(byOrder).forEach(a => {
            const cat = _articleCategory(a);
            if (!groups.has(cat)) groups.set(cat, []);
            groups.get(cat).push(a);
        });
        const entries = [...groups.entries()];
        const own = _normGroupOrder(_settings.groupOrder);
        const order = own.length ? own : _catOrder();
        entries.sort((x, y) => {
            if (x[0] === UNCATEGORIZED) return 1;
            if (y[0] === UNCATEGORIZED) return -1;
            const ix = order.indexOf(x[0]), iy = order.indexOf(y[0]);
            if (ix !== -1 || iy !== -1) {
                if (ix === -1) return 1;
                if (iy === -1) return -1;
                return ix - iy;
            }
            return x[0].localeCompare(y[0], 'ru', { sensitivity: 'base' });
        });
        return entries;
    }

    // Порядок групп-вкладок задаёт пользователь (перетаскивание в режиме «Редактировать»); хранится в браузере по кабинету.
    function _catOrderKey() { return 'rnp_cat_order:' + (_cab || ''); }
    function _catOrder() {
        try { const v = JSON.parse(localStorage.getItem(_catOrderKey()) || '[]'); return Array.isArray(v) ? v : []; }
        catch (e) { return []; }
    }
    function _moveCategory(cat, beforeCat, after) {
        if (!cat || !beforeCat || cat === beforeCat) return;
        const current = _groupByCategory(_rnpVisibleArticles()).map(g => g[0]).filter(c => c !== UNCATEGORIZED);
        const list = current.filter(c => c !== cat);
        let i = list.indexOf(beforeCat);
        if (i === -1) return;
        if (after) i += 1;
        list.splice(i, 0, cat);
        try { localStorage.setItem(_catOrderKey(), JSON.stringify(list)); } catch (e) {}
        _saveSettings({ options: { ..._settingsOptions(), groupOrder: list.concat(_normGroupOrder(_settings.groupOrder).filter(c => !list.includes(c))) } }).catch(() => {});
        _refreshTabsBar();
    }
    let _catDndBound = false;
    function _bindCatDnd() {
        if (_catDndBound) return;
        _catDndBound = true;
        let dragCat = null;
        const grp = (e) => e.target.closest && e.target.closest('.rnp-cat-group[data-cat]');
        document.addEventListener('dragstart', (e) => {
            const g = grp(e);
            if (!g || !_editMode) return;
            dragCat = g.dataset.cat;
            g.classList.add('is-dragging');
            try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragCat); } catch (_) {}
        });
        document.addEventListener('dragover', (e) => {
            const g = grp(e);
            if (!g || dragCat == null || !_editMode) return;
            e.preventDefault();
            document.querySelectorAll('.rnp-cat-group.drop-before,.rnp-cat-group.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
            if (g.dataset.cat === dragCat) return;
            const r = g.getBoundingClientRect();
            g.classList.add(e.clientX > r.left + r.width / 2 ? 'drop-after' : 'drop-before');
        });
        document.addEventListener('drop', (e) => {
            const g = grp(e);
            if (!g || dragCat == null || !_editMode) return;
            e.preventDefault();
            const r = g.getBoundingClientRect();
            const after = e.clientX > r.left + r.width / 2;
            const cat = dragCat; dragCat = null;
            _moveCategory(cat, g.dataset.cat, after);
        });
        document.addEventListener('dragend', () => {
            dragCat = null;
            document.querySelectorAll('.rnp-cat-group.is-dragging,.rnp-cat-group.drop-before,.rnp-cat-group.drop-after')
                .forEach(x => x.classList.remove('is-dragging', 'drop-before', 'drop-after'));
        });
    }
    function _isCatCollapsed(cat) {
        try { return (JSON.parse(localStorage.getItem('rnp_collapsed_cats') || '{}'))[cat] === true; }
        catch (e) { return false; }
    }
    function toggleCategory(cat) {
        const list = _rnpVisibleArticles().filter(a => _articleCategory(a) === cat);
        const inGroup = list.some(a => a.nm_id == _activeNm);
        const wasCollapsed = _isCatCollapsed(cat);
        if (_activeNm !== SUMMARY_TAB && _activeNm !== GENERAL_TAB && list.length && !inGroup) {
            let map = {};
            try { map = JSON.parse(localStorage.getItem('rnp_collapsed_cats') || '{}'); } catch (e) {}
            map[cat] = false;
            try { localStorage.setItem('rnp_collapsed_cats', JSON.stringify(map)); } catch (e) {}
            _refreshTabsBar();
            pick(list[0].nm_id);
            return;
        }
        let map = {};
        try { map = JSON.parse(localStorage.getItem('rnp_collapsed_cats') || '{}'); } catch (e) {}
        const nowCollapsed = !wasCollapsed;
        map[cat] = nowCollapsed;
        try { localStorage.setItem('rnp_collapsed_cats', JSON.stringify(map)); } catch (e) {}
        // Простое сворачивание/разворачивание — точечно переключаем класс и стрелку у уже
        // существующего узла, без полной перерисовки панели вкладок (RNP.refresh() вызывал
        // innerHTML всей панели на каждый клик — на кабинетах с десятками артикулов это заметно
        // лагало, и нетерпеливый повторный клик успевал отменить первое переключение).
        const groupEl = Array.from(document.querySelectorAll('.rnp-cat-group')).find(el => el.dataset.cat === cat);
        if (groupEl) {
            groupEl.classList.toggle('collapsed', nowCollapsed);
            const arrow = groupEl.querySelector('.rnp-cat-arrow');
            if (arrow) arrow.textContent = nowCollapsed ? '▸' : '▾';
        } else {
            _refreshTabsBar();
        }
        if (_activeNm === SUMMARY_TAB || _activeNm === GENERAL_TAB) _afterPaint().then(() => _renderActiveTable());
    }

    // Названия групп и скрытые группы дополнительно держим на устройстве: если база отказала в записи
    // (права, сеть), настройка всё равно не пропадает после обновления страницы.
    function _localOptsKey(cab) { return 'rnp_local_opts:' + (cab || _cab || ''); }
    function _writeLocalOpts() {
        try {
            localStorage.setItem(_localOptsKey(), JSON.stringify({
                ts: Date.now(),
                groupNames: _normGroupNames(_settings.groupNames),
                hiddenGroups: _hiddenGroupList(),
                groupOrder: _normGroupOrder(_settings.groupOrder),
                artOrder: _normArtOrder(_settings.artOrder),
            }));
        } catch (e) {}
    }
    function _readLocalOpts(cab) {
        try { return JSON.parse(localStorage.getItem(_localOptsKey(cab)) || 'null'); } catch (e) { return null; }
    }
    function _failToast(msg) {
        try {
            if (window.NrUi && window.NrUi.toast) { window.NrUi.toast('error', 'Не сохранилось', msg, { duration: 6000 }); return; }
        } catch (e) {}
        _copyToast(msg);
    }

    /** Другой кабинет: настройки прежнего (налог, группы, токен) не остаются. Пока база отвечает, берём последние известные с устройства. */
    function _resetSettings(cab) {
        let last = null; try { last = JSON.parse(localStorage.getItem('nr_rnp_set_' + cab) || 'null'); } catch (e) { /* без памяти */ }
        _settings = { ..._SET_DEF, ...(last ? { exchangeRate: last.rate || 13.5, calcPeriod: last.period || 7, ..._normalizeOptions(last.options) } : {}) };
        _setCab = cab; _setReadCab = null; _setBase = _settingsOptions();
    }
    function _settingsKnown(cab) {
        _setReadCab = cab; _setBase = _settingsOptions();
        try { localStorage.setItem('nr_rnp_set_' + cab, JSON.stringify({ rate: _settings.exchangeRate, period: _settings.calcPeriod, options: _setBase })); } catch (e) { /* без памяти */ }
    }

    async function _loadSettings(cab, gen) {
        _settingsInDb = false;
        try {
            const { data, error: _setErr } = await _db.from('rnp_settings').select('*').eq('cabinet_id', cab).maybeSingle();
            if (_isStaleInit(gen, cab)) return;
            // Ошибка чтения не значит «настроек нет»: иначе «настройки по умолчанию» перезапишут настоящие (в т.ч. токен)
            if (_setErr) { _settingsInDb = true; console.warn('[RNP] settings load:', _setErr.message); return; }
            if (data) {
                _settingsInDb = true;
                _settings = {
                    ..._settings,
                    exchangeRate: data.exchange_rate || 13.5,
                    calcPeriod: data.calc_period || 7,
                    promotionToken: data.promotion_api_token || '',
                    ..._normalizeOptions(data.options),
                };
            }
            // Запись на устройстве новее записи в базе (база отказала при сохранении): берём локальную.
            const loc = _readLocalOpts(cab);
            if (loc && loc.ts && (!data || !data.updated_at || loc.ts > Date.parse(data.updated_at))) {
                _settings = { ..._settings, groupNames: _normGroupNames(loc.groupNames), hiddenGroups: Array.isArray(loc.hiddenGroups) ? loc.hiddenGroups : _settings.hiddenGroups,
                    groupOrder: loc.groupOrder ? _normGroupOrder(loc.groupOrder) : _settings.groupOrder, artOrder: loc.artOrder ? _normArtOrder(loc.artOrder) : _settings.artOrder };
            }
            _settingsKnown(cab);
        } catch(e) { console.warn('[RNP] settings load:', e.message); }
    }

    async function _ensureDefaultSettings() {
        if (_settingsInDb || !_cab) return;
        try {
            if (_setReadCab !== _cab) return;
            await _saveSettings({});
            _settingsInDb = true;
            console.info('[RNP] default settings created for cabinet', _cab);
        } catch (e) { console.warn('[RNP] default settings:', e.message); }
    }

    async function _saveSettings(updates) {
        const cab = _cab;
        if (_setReadCab !== cab) {
            // Настройки этого кабинета не прочитались: сначала читаем, потом кладём только саму правку,
            // иначе налог, группы и токен в базе затёрлись бы значениями по умолчанию.
            const now = { ..._settingsOptions(), ...(updates.options || {}) }, diff = {};
            Object.keys(now).forEach((k) => { if (JSON.stringify(now[k]) !== JSON.stringify(_setBase[k])) diff[k] = now[k]; });
            await _loadSettings(cab, _initGen);
            if (_cab !== cab) return;
            if (_setReadCab !== cab) {
                Object.assign(_settings, _normalizeOptions({ ..._settingsOptions(), ...diff }));
                if (!(window.NrViewer && window.NrViewer.on)) _failToast('Настройка не записана: база не ответила. Повторите чуть позже.');
                return;
            }
            updates = { ...updates, options: diff };
        }
        if (updates.exchangeRate !== undefined) _settings.exchangeRate = updates.exchangeRate;
        if (updates.calcPeriod !== undefined) _settings.calcPeriod = updates.calcPeriod;
        if (updates.promotionToken !== undefined) _settings.promotionToken = updates.promotionToken;
        if (updates.options) Object.assign(_settings, _normalizeOptions({ ..._settingsOptions(), ...updates.options }));
        if (updates.options) _writeLocalOpts();
        try {
            const { error } = await _db.from('rnp_settings').upsert({
                cabinet_id: cab,
                exchange_rate: _settings.exchangeRate,
                calc_period: _settings.calcPeriod,
                promotion_api_token: _settings.promotionToken,
                options: _settingsOptions(),
                updated_at: new Date().toISOString()
            }, { onConflict: 'cabinet_id' });
            // supabase-js не бросает исключение при отказе базы: раньше настройка тихо не сохранялась
            // и после обновления страницы группа снова появлялась.
            if (error) throw error;
            if (_cab === cab) _settingsKnown(cab);
        } catch(e) {
            console.warn('[RNP] settings save:', e && e.message);
            if (window.NrViewer && window.NrViewer.on) return;
            _failToast('Настройка сохранена только на этом устройстве: ' + String((e && e.message) || 'база не ответила').slice(0, 80));
        }
    }

    // ─── ARTICLES ─────────────────────────────────────────────────────────────
    let _articlesErr = ''; // кабинет, у которого список артикулов не удалось прочитать
    async function _loadArticles(cab, gen) {
        const mp = _mp(); // площадку могли сменить, пока ждали ответ: чужие артикулы не берём
        try {
            const data = await _fetchAllRows('rnp_articles', [
                { op: 'eq', column: 'cabinet_id', value: cab },
            ]);
            if (gen !== undefined && _isStaleInit(gen, cab)) return;
            if (cab !== _cab || mp !== _mp()) return;
            // Неполная загрузка (страница не прошла) не заменяет уже показанный список: иначе часть артикулов пропадала с экрана
            if (_partialFetch.has('rnp_articles') && _articlesCab === cab && _articles.length > (data || []).length) return;
            // Список не загрузился совсем: это сбой, а не «артикулов нет»; следующий заход прочитает заново
            _articlesErr = (_partialFetch.has('rnp_articles') && !(data || []).length) ? cab : '';
            if (_articlesErr) return;
            _articles = (data || []).sort((a, b) => Number(a.nm_id) - Number(b.nm_id));
            _articlesCab = cab;
        } catch(e) { if (mp === _mp()) _articlesErr = cab; console.warn('[RNP] articles load:', e.message); }
    }

    /**
     * Подтягивает артикулы кабинета из заказов.
     *  activateNew — новые сразу включать в РНП;
     *  prune       — удалять артикулы, которых больше нет в заказах
     *                (только по явной кнопке «Из заказов», авто-синк не удаляет).
     * Все записи идут в кабинет, зафиксированный на старте: если пользователь
     * переключил кабинет посреди синка — прерываемся, ничего не пишем в чужой.
     */
    async function _syncFromOrders(opts = {}) {
        if (_mp() !== 'wb') return { ok: true, added: 0 };
        const { silent = false, activateNew = false, prune = true } = opts;
        const snapReq = _loadRequestId();
        const cab = _cab;
        const stale = () => cab !== _cab || cab !== (window.currentCabinetId || cab);
        try {
            const nmIds = await _fetchCabinetNmIds(cab, snapReq);
            if (nmIds === null || stale()) {
                console.log('[RNP] устаревший запрос syncFromOrders — игнорируем');
                return { ok: false, added: 0 };
            }

            const allNmIds = (nmIds || []).map(String).filter(Boolean);

            if (!allNmIds.length) {
                if (!silent) _nrDialog('Нет данных', 'Сначала загрузите данные кабинета на вкладке Оцифровка → Дашборд.', 'warning');
                return { ok: false, added: 0 };
            }
            if (_articlesCab !== cab) {
                await _loadArticles(cab);
                if (stale()) return { ok: false, added: 0 };
            }
            const known = new Set(_cabArticles().map(a => Number(a.nm_id)));
            // Пачками, а не по одному артикулу: на новом кабинете с сотнями
            // nm_id последовательные upsert'ы держали РНП в спиннере минуту+.
            const toInsert = [];
            for (const nmStr of allNmIds) {
                const nmId = Number(nmStr);
                if (!nmId || known.has(nmId)) continue;
                toInsert.push({
                    cabinet_id: cab, nm_id: nmId, name: `Артикул ${nmId}`,
                    photo_url: '', is_active: activateNew, cost_price: 0,
                    manual_data: {},
                });
            }
            for (let i = 0; i < toInsert.length; i += 200) {
                if (stale()) return { ok: false, added: 0 };
                // supabase-js не бросает исключение при отказе базы: раньше новые артикулы тихо не записывались
                const ins = await _db.from('rnp_articles').upsert(toInsert.slice(i, i + 200), { onConflict: 'cabinet_id,nm_id', ignoreDuplicates: true });
                if (ins && ins.error) { console.warn('[RNP] новые артикулы не записались:', ins.error.message); return { ok: false, added: 0 }; }
            }
            if (prune) {
                const keepSet = new Set(allNmIds.map(Number));
                // manual_data.archive: старый товар, которого на WB уже нет, оставлен ради прошлых периодов
                const staleIds = _cabArticles().filter(a => !keepSet.has(Number(a.nm_id)) && !a.manual_data?.archive).map(a => a.nm_id);
                // Неполный ответ WB (например, оборвалась загрузка) не должен стереть половину артикулов кабинета
                const mass = _partialFetch.has('rnp_articles') || (staleIds.length > 5 && staleIds.length > _cabArticles().length * 0.5);
                if (mass) console.warn('[RNP] удаление пропущено: пропало слишком много артикулов сразу (' + staleIds.length + '), похоже на неполный ответ WB');
                for (let i = 0; i < staleIds.length && !mass; i += 200) {
                    if (stale()) return { ok: false, added: toInsert.length };
                    const del = await _db.from('rnp_articles').delete().eq('cabinet_id', cab).in('nm_id', staleIds.slice(i, i + 200));
                    if (del && del.error) { console.warn('[RNP] не удалось убрать лишние артикулы:', del.error.message); break; }
                }
            }
            if (stale()) return { ok: false, added: toInsert.length };
            await _loadArticles(cab);
            if (toInsert.length) console.info('[RNP] новых артикулов из заказов:', toInsert.length);
            _backfillSellerArticlesFromDb().catch(e => console.warn('[RNP] seller backfill:', e.message));
            return { ok: _cabArticles().length > 0, added: toInsert.length };
        } catch(e) {
            console.error('[RNP] sync:', e.message);
            if (!silent) _nrDialog('Ошибка', 'Не удалось подтянуть артикулы из заказов.', 'error');
            return { ok: false, added: 0 };
        }
    }

    /** Фоновая догрузка новых артикулов из каталога WB и из заказов.
     *  Добавляем как активные, ничего не удаляем.
     *  Не чаще раза в 6 часов на кабинет: база перечитывает для этого все заказы (до 6 с), и на каждом заходе
     *  это мешало загрузке самих цифр. Ночью новые артикулы добавляет сервер, кнопка «Обновить» работает всегда. */
    async function _syncNewArticles(cabId) {
        if (!_db || _cab !== cabId || _mp() !== 'wb') return 0;
        const key = 'nr_rnp_arts_next_' + cabId, next = (h) => { try { localStorage.setItem(key, String(Date.now() + h * 3600e3)); } catch (e) { /* без памяти */ } };
        try { if (Number(localStorage.getItem(key)) > Date.now()) return 0; } catch (e) { /* без памяти */ }
        next(0.5); // если не получится, повторим через полчаса, а не на каждом заходе
        const fromCards = await _syncFromContentCards({
            silent: true, activateNew: true, activateCatalog: true, force: true,
        });
        if (_cab !== cabId) return 0;
        const fromOrders = await _syncFromOrders({ silent: true, activateNew: true, prune: false });
        if (fromOrders.ok) next(6);
        const added = (fromCards.added || 0) + (fromOrders.added || 0);
        if (_cab !== cabId || !added) return 0;
        if (document.getElementById('tab-rnp')?.classList.contains('active')) {
            openMain(true).catch(e => console.warn('[RNP] rerender after new articles:', e.message));
        }
        if (document.getElementById('rnp-settings-overlay')?.classList.contains('is-open')) {
            _renderSettings({ preserveScroll: true });
        }
        return added;
    }

    async function _syncFromContentCards(opts = {}) {
        const { silent = false, activateNew = false, activateCatalog = false, force = false } = opts;
        if (!_callProxy || !_cab) return { ok: false, added: 0 };
        if (_mp() !== 'wb') return { ok: false, added: 0 }; // в режиме Ozon в памяти артикулы Ozon: синк WB принял бы все карточки за новые
        const cab = _cab;
        try {
            const resp = await _callProxyTimed('content_cards', {
                limit: 100, withPhoto: -1, textSearch: '', force,
            }, cab);
            const cards = resp?.cards || resp?.data?.cards || [];
            if (!cards.length) {
                if (!silent) _nrDialog('Нет карточек', 'WB не вернул карточки товаров. Проверьте токен кабинета.', 'warning');
                return { ok: false, added: 0 };
            }
            if (_articlesCab !== cab) await _loadArticles(cab);
            const known = new Set(_cabArticles().map(a => Number(a.nm_id)));
            const toUpsert = [];
            let added = 0;
            for (const card of cards) {
                const nmId = Number(card.nmID || card.nmId);
                if (!nmId) continue;
                const sa = _extractSellerArticle(card);
                const displayName = sa
                    || String(card.title || card.object || card.vendorCode || `Артикул ${nmId}`).trim();
                const existing = _cabArticles().find(a => Number(a.nm_id) === nmId);
                const md = { ...(existing?.manual_data || {}) };
                if (sa) md.seller_article = sa;
                if (!known.has(nmId)) added++;
                toUpsert.push({
                    cabinet_id: cab, nm_id: nmId, name: displayName,
                    photo_url: existing?.photo_url || '',
                    is_active: existing ? !!existing.is_active : (activateCatalog || activateNew),
                    cost_price: existing?.cost_price || 0,
                    manual_data: md,
                });
            }
            // Известные артикулы обновляем как раньше. Неизвестные (по состоянию в памяти) только добавляем и НЕ перезаписываем уже
            // существующие строки: иначе при устаревших данных в памяти синк обнулял бы себестоимость, «в пути», «в плане» и фото.
            const knownRows = toUpsert.filter((r) => known.has(Number(r.nm_id)));
            const newRows = toUpsert.filter((r) => !known.has(Number(r.nm_id)));
            for (let i = 0; i < knownRows.length; i += 200) {
                if (_cab !== cab) return { ok: false, added: 0 };
                const u1 = await _db.from('rnp_articles').upsert(knownRows.slice(i, i + 200), { onConflict: 'cabinet_id,nm_id' });
                if (u1 && u1.error) { console.warn('[RNP] карточки WB не записались:', u1.error.message); return { ok: false, added: 0 }; }
            }
            for (let i = 0; i < newRows.length; i += 200) {
                if (_cab !== cab) return { ok: false, added: 0 };
                const u2 = await _db.from('rnp_articles').upsert(newRows.slice(i, i + 200), { onConflict: 'cabinet_id,nm_id', ignoreDuplicates: true });
                if (u2 && u2.error) { console.warn('[RNP] новые карточки WB не записались:', u2.error.message); return { ok: false, added: 0 }; }
            }
            if (_cab !== cab) return { ok: false, added };
            await _loadArticles(cab);
            if (added) console.info('[RNP] новых артикулов из карточек WB:', added);
            return { ok: _cabArticles().length > 0, added };
        } catch (e) {
            console.error('[RNP] content sync:', e.message);
            if (!silent) _nrDialog('Ошибка', 'Не удалось загрузить карточки из WB.', 'error');
            return { ok: false, added: 0 };
        }
    }

    async function _setAllActive(on) {
        if (_mp() !== 'wb') return true; // массовое включение трогает все артикулы кабинета (WB), в режиме Ozon его быть не должно
        if (!_db || !_cab) return true;
        if (!_articles.some(a => a.is_active !== on)) return true;
        const prev = _articles, cab0 = _cab;
        _articles = _articles.map(a => ({ ...a, is_active: on }));
        const { error } = await _db.from('rnp_articles').update({ is_active: on }).eq('cabinet_id', cab0);
        // Откат только если кабинет не сменили за время запроса, иначе вернули бы чужой список
        if (error) { console.warn('[RNP] setAllActive:', error.message); if (_cab === cab0 && _articles !== prev) _articles = prev; return false; }
        return true;
    }

    async function _bootstrapCabinetIfNeeded() {
        if (!_cab) return;
        await _ensureDefaultSettings();

        const initKey = `rnp_cabinet_init_${_cab}`;
        let initialized = false;
        try { initialized = !!localStorage.getItem(initKey); } catch (e) {}

        if (!_articles.length) {
            console.info('[RNP] bootstrapping new cabinet', _cab);
            const fromCards = await _syncFromContentCards({
                silent: true, activateNew: true, activateCatalog: true, force: true,
            });
            const fromOrders = await _syncFromOrders({ silent: true, activateNew: true, prune: false });
            const ok = !!(fromCards.ok || fromOrders.ok);
            if (_articles.length && !_articles.some(a => a.is_active)) {
                await _setAllActive(true);
            }
            if (_articles.length) {
                try { localStorage.setItem(initKey, '1'); } catch (e) {}
                console.info('[RNP] bootstrap done:', _articles.filter(a => a.is_active).length, '/', _articles.length, 'active');
            } else if (!ok) {
                console.warn('[RNP] bootstrap: no articles yet — run dashboard sync or «Из заказов»');
            }
            return;
        }

        if (!initialized && !_articles.some(a => a.is_active)) {
            await _setAllActive(true);
            try { localStorage.setItem(initKey, '1'); } catch (e) {}
            console.info('[RNP] activated', _articles.length, 'articles for new cabinet', _cab);
        }
        // Кабинет уже с артикулами: всё равно сверить каталог WB —
        // иначе новые карточки без заказов и выключенные из старого синка
        // не видны (Zevina 1: 5 из 170).
        try {
            const lastKey = `rnp_catalog_sync_${_cab}`;
            const last = Number(localStorage.getItem(lastKey) || 0);
            if (!last || Date.now() - last > 30 * 60 * 1000) {
                await _syncFromContentCards({
                    silent: true, activateNew: true, activateCatalog: true, force: true,
                });
                try { localStorage.setItem(lastKey, String(Date.now())); } catch (e) {}
            }
        } catch (e) {
            console.warn('[RNP] catalog ensure:', e.message);
        }
    }

    async function _updateArticle(nmId, updates) {
        // Локальное состояние меняем сразу — кнопка должна отреагировать в этот же кадр, не ждать
        // ответ WB-базы (раньше в «Настройках РНП» тумблер визуально отставал от клика на время
        // запроса — отсюда ощущение «лагает»). Запись в базу идёт следом, в фоне; если она не
        // прошла — тихо откатываем локальное состояние и сообщаем через возвращаемое значение,
        // не ломая остальных вызывающих (контракт «никогда не бросает» не меняем).
        const cab0 = _cab, list0 = _articles;
        const idx = _articles.findIndex(a => a.nm_id == nmId);
        const prev = idx >= 0 ? { ..._articles[idx] } : null;
        if (idx >= 0) _articles[idx] = { ..._articles[idx], ...updates };
        try {
            const { error } = await _db.from('rnp_articles').update(updates).eq('cabinet_id', cab0).eq('nm_id', nmId);
            if (error) throw error;
            return true;
        } catch (e) {
            // Откат по артикулу, а не по номеру в массиве: список мог обновиться или смениться кабинет
            if (prev && _cab === cab0) {
                const j = _articles === list0 ? idx : _articles.findIndex(a => a.nm_id == nmId);
                if (j >= 0 && _articles[j] && _articles[j].nm_id == nmId) _articles[j] = prev;
            }
            console.warn('[RNP] updateArticle:', e && e.message);
            return false;
        }
    }

    // ─── CALENDAR ─────────────────────────────────────────────────────────────
    let _refMonthKey = null; // e.g. '2026-06' — null = live current month
    // Период берётся из общего выбора дат в шапке (как в Дашборде и Контроле РК): {from, to} в YYYY-MM-DD.
    // Больше RNP_MAX_RANGE_DAYS дней в таблицу не помещается — берём последние дни периода.
    const RNP_MAX_RANGE_DAYS = 62;
    let _extRange = null;

    function _clipRange(from, to) {
        const re = /^\d{4}-\d{2}-\d{2}$/;
        if (!re.test(String(from)) || !re.test(String(to))) return null;
        let a = String(from), b = String(to);
        if (a > b) { const t = a; a = b; b = t; }
        const spanDays = Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000) + 1;
        if (spanDays > RNP_MAX_RANGE_DAYS) {
            const d = new Date(b + 'T12:00:00Z');
            d.setUTCDate(d.getUTCDate() - (RNP_MAX_RANGE_DAYS - 1));
            return { from: d.toISOString().split('T')[0], to: b, clipped: true };
        }
        return { from: a, to: b, clipped: false };
    }

    function _refDate() {
        if (_extRange) {
            const [y, m] = _extRange.to.split('-').map(Number);
            return new Date(y, m - 1, 1);
        }
        if (!_refMonthKey) return null;
        const [y, m] = _refMonthKey.split('-').map(Number);
        return new Date(y, m - 1, 1);
    }

    function _monthKey(d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }

    function _viewMonthKey() {
        return _monthKey(_refDate() || new Date());
    }

    function _parseMonthKey(key) {
        if (!key) return null;
        const [y, m] = String(key).split('-').map(Number);
        if (!y || !m) return null;
        return new Date(y, m - 1, 1);
    }

    function _capMonth(s) {
        const t = String(s || '');
        return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
    }

    function _monthWith(m0) {
        return ['январём', 'февралём', 'мартом', 'апрелем', 'маем', 'июнем',
            'июлем', 'августом', 'сентябрём', 'октябрём', 'ноябрём', 'декабрём'][m0] || '';
    }

    function _monthOptionsHtml() {
        const real = new Date();
        const opts = [];
        for (let i = 0; i < 12; i++) {
            const d = new Date(real.getFullYear(), real.getMonth() - i, 1);
            const key = _monthKey(d);
            const label = _capMonth(d.toLocaleString('ru', { month: 'long', year: 'numeric' }));
            const selected = (i === 0 && !_refMonthKey) || _refMonthKey === key;
            opts.push(`<option value="${key}"${selected ? ' selected' : ''}>${i === 0 ? 'Текущий · ' : ''}${label}</option>`);
        }
        return opts.join('');
    }

    function _compareMonthChoices() {
        const view = _refDate() || new Date();
        const months = [];
        for (let i = 1; i <= 12; i++) {
            const d = new Date(view.getFullYear(), view.getMonth() - i, 1);
            months.push({
                key: _monthKey(d),
                label: _capMonth(d.toLocaleString('ru', { month: 'long', year: 'numeric' })),
                with: _monthWith(d.getMonth()),
                isPrev: i === 1,
            });
        }
        return months;
    }

    function _weeksCollapsed() {
        return !_compareMonthKey;
    }

    /** Активные артикулы текущего кабинета для настроек звука заказов. */

    // Готовые периоды в памяти: вернулись на дату, которую уже смотрели, и все цифры сразу на месте; свежие подставятся тихо.
    const _rangeDone = new Map(), RANGE_KEEP = 24;
    const _rangeKey = (cal) => _generalKey(cal) + '|' + _mp();
    function _rangeSave(cal) {
        const dates = _calAllDates(cal), key = _rangeKey(cal), rows = {};
        Object.keys(_dataCache).forEach(nm => { const o = {}; dates.forEach(d => { const r = _dataCache[nm][d]; if (r) o[d] = r; }); rows[nm] = o; });
        _rangeDone.delete(key);
        _rangeDone.set(key, { rows, totals: _cabTotals, totalsKey: _cabTotalsKey, ghKey: _ghKey, gh: [_ghHealth, _ghLogi, _ghPayouts, _ghBalance], ff: _ffExtra, price: _priceDaily, metrics: _metricsCache, at: Date.now() });
        if (_rangeDone.size > RANGE_KEEP) _rangeDone.delete(_rangeDone.keys().next().value);
    }
    function _rangeRestore(cal) {
        const s = _rangeDone.get(_rangeKey(cal));
        if (!s) return null;
        Object.keys(s.rows).forEach(nm => { _dataCache[nm] = { ...(_dataCache[nm] || {}), ...s.rows[nm] }; });
        _cabTotals = s.totals; _cabTotalsKey = s.totalsKey; _ghKey = s.ghKey; [_ghHealth, _ghLogi, _ghPayouts, _ghBalance] = s.gh;
        _ffExtra = s.ff; _priceDaily = s.price; _metricsCache = s.metrics;
        return s;
    }

    /** Период из общего выбора дат в шапке. opts.noReload — только запомнить (перед первой отрисовкой). */
    let _rangeSeq = 0;
    async function setDateRange(from, to, opts) {
        const r = _clipRange(from, to);
        if (!r) return;
        const first = !_extRange;
        const changed = first || _extRange.from !== r.from || _extRange.to !== r.to;
        // До первой установки РНП рисует целый текущий месяц (и из снимка тоже). Если выбран другой период (например октябрь),
        // первая установка тоже обязана перегрузить и перерисовать таблицу, иначе остаются колонки ноября.
        let firstDiffers = false;
        if (first) {
            const n = new Date(); const mk = _monthKey(n);
            const last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
            firstDiffers = r.from !== mk + '-01' || r.to !== mk + '-' + String(last).padStart(2, '0');
        }
        _extRange = r;
        _cabinetColsCacheKey = '';
        _cabinetColsCacheVal = null;
        if (r.clipped && changed && !opts?.noReload) {
            window.NrNotify?.push({
                title: 'РНП показывает не больше 62 дней',
                detail: `Выбранный период длиннее, показаны последние дни: ${r.from} — ${r.to}.`,
                key: 'rnp-range-clipped',
            });
        }
        // Первая установка идёт до загрузки кабинета — данные подтянет сам запуск РНП.
        if (opts?.noReload || !changed) return;
        if (first && !(firstDiffers && _cab && document.querySelector('#tab-rnp .rnp-workspace'))) return;
        if (_compareMonthKey && _compareMonthKey >= _viewMonthKey()) {
            _compareMonthKey = null;
            try { localStorage.setItem('rnp_compare_month', ''); } catch (e) {}
        }
        const seq = ++_rangeSeq;
        // Новый период виден сразу: колонки с датами рисуем в тот же миг, цифры под ними размыты, пока идёт загрузка.
        // Заказы, планы и остатки (или снимок с устройства) подставляются, как только пришли; финансы и реклама следом.
        // Возвращаем управление сразу после первой отрисовки, экран не висит размытым (владелец, 10 декабря 2026).
        const known = _rangeRestore(_buildCalendar());
        // «По артикулам»: колонки не зависят от дат, пустой период рисовать незачем (сотни колонок, каждая перерисовка заметна).
        const byArt = _activeNm === BYART_TAB && !!document.querySelector('#rnp-sheet-body .rnp-byart');
        let fullDone = false;
        _setRangeWait(!known, byArt);
        try { _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null; if (known || !byArt) await _renderActiveTable(); } catch (e) { /* догрузка перерисует */ }
        const fullP = (async () => {
            const ok = await _loadRnpData({ onCore: () => {
                if (known || seq !== _rangeSeq) return; // готовые цифры неполными не заменяем
                const paint = () => {
                    if (fullDone || seq !== _rangeSeq) return;
                    _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null;
                    _rnpLatePending = true; // реклама и финансы ещё едут: плашки, а не нули (владелец, 28 декабря 2026)
                    Promise.resolve(_renderActiveTable()).catch(() => {}).then(() => { if (seq === _rangeSeq) _setRangeWait(false); });
                };
                // Финансы обычно приходят почти сразу за заказами: рисуем один раз со всем, а если задержались, показываем заказы.
                if (byArt) setTimeout(paint, 500); else paint();
            } });
            fullDone = true;
            if (seq !== _rangeSeq) return; // за это время период сменили ещё раз: рисует последняя загрузка
            _rnpLatePending = false;
            _setRangeWait(false);
            if (ok === false) return;
            await _renderActiveTable();
            // Страница План/факт открыта: период в шапке один на РНП и План/факт, перерисовываем и её.
            if (document.getElementById('tab-rnp-planfact')?.classList.contains('active')) await _refreshPlanFactPage();
        })();
        fullP.catch((e) => { fullDone = true; const cut = seq === _rangeSeq && _rnpLatePending; if (cut) _rnpLatePending = false; _setRangeWait(false); if ((byArt || cut) && seq === _rangeSeq) _renderActiveTable().catch(() => {}); console.warn('[RNP] период:', e && e.message || e); });
    }
    // soft: таблица из тысяч ячеек. Плашка в каждой ячейке стоит браузеру полсекунды, это дольше самой загрузки,
    // поэтому сразу приглушаем таблицу целиком, а плашки ставим, только если ждём дольше 0,7 с.
    let _waitTimer = 0;
    function _setRangeWait(on, soft) {
        const b = document.getElementById('rnp-sheet-body');
        clearTimeout(_waitTimer);
        if (b) b.style.opacity = on && soft ? '.3' : '';
        if (on && soft) { _waitTimer = setTimeout(() => _setRangeWait(true), 700); return; }
        if (b) { if (on) b.setAttribute('data-rnp-wait', '1'); else b.removeAttribute('data-rnp-wait'); }
    }

    async function setRefMonth(val) {
        const real = new Date();
        const liveKey = _monthKey(real);
        _refMonthKey = (!val || val === liveKey) ? null : val;
        try { localStorage.setItem('rnp_ref_month', _refMonthKey || ''); } catch (e) {}
        if (_compareMonthKey && _compareMonthKey >= _viewMonthKey()) {
            _compareMonthKey = null;
            try { localStorage.setItem('rnp_compare_month', ''); } catch (e) {}
        }
        await _loadRnpData();
        await _renderActiveTable();
    }

    let _calMemoKey = '', _calMemoVal = null;
    function _buildCalendar() {
        // Режим «месяцы по плану» убран вместе с выбором «План → неделя/месяц»: период задаётся датами в шапке.
        // Календарь пересчитывался десятки раз за отрисовку: кэшируем по входам (диапазон, месяц, сравнение, сегодня по WB).
        const key = [_extRange ? _extRange.from + '~' + _extRange.to : '', _refMonthKey || '', _compareMonthKey || '', _wbTodayStr(new Date())].join('|');
        if (key === _calMemoKey && _calMemoVal) return { ..._calMemoVal };
        const cal = _buildWeekCalendar(_refDate());
        _calMemoVal = { ...cal, weeksAvailable: (cal.weeks || []).length };
        _calMemoKey = key;
        return { ..._calMemoVal };
    }

    function _calAllDates(cal) {
        if (cal.mode === 'month') return (cal.months || []).flatMap(m => m.dates);
        return [...cal.weeks.flatMap(w => w.dates), ...cal.days.map(d => d.date)];
    }

    function _calTimelineSpan(cal) {
        if (cal.mode === 'month') return cal.months?.length || 0;
        return cal.days.length;
    }

    function _weeksForMonth(y, m0) {
        const daysIn = new Date(y, m0 + 1, 0).getDate();
        const weeks = [];
        let wk = null;
        for (let d = 1; d <= daysIn; d++) {
            const dt = new Date(y, m0, d);
            const iso = dt.getDay() === 0 ? 7 : dt.getDay();
            if (iso === 1 || d === 1) {
                if (wk?.dates.length) {
                    wk.label = _weekLabel(wk.dates, weeks.length + 1);
                    wk.weekStart = wk.dates[0];
                    wk.weekNum = weeks.length + 1;
                    weeks.push(wk);
                }
                wk = { type: 'week', label: '', dates: [], weekStart: _dateStr(y, m0 + 1, d) };
            }
            wk.dates.push(_dateStr(y, m0 + 1, d));
        }
        if (wk?.dates.length) {
            wk.label = _weekLabel(wk.dates, weeks.length + 1);
            wk.weekStart = wk.dates[0];
            wk.weekNum = weeks.length + 1;
            weeks.push(wk);
        }
        return weeks;
    }

    function _buildWeekCalendar(refDate) {
        const realNow = new Date();
        const today = refDate || realNow;
        const Y = today.getFullYear();
        const M = today.getMonth();
        const viewKey = _monthKey(today);
        const cmp = _parseMonthKey(_compareMonthKey);
        const cmpKey = cmp ? _monthKey(cmp) : '';
        const useCmp = !!(cmp && cmpKey && cmpKey !== viewKey);
        const weeks = useCmp ? _weeksForMonth(cmp.getFullYear(), cmp.getMonth()) : [];
        const prevName = useCmp
            ? _capMonth(cmp.toLocaleString('ru', { month: 'long', year: 'numeric' }))
            : '';

        let currName = _capMonth(today.toLocaleString('ru', { month: 'long', year: 'numeric' }));
        const currDaysInMonth = new Date(Y, M + 1, 0).getDate();
        const realTodayStr = _wbTodayStr(realNow);
        const [ry, rm, rd] = realTodayStr.split('-').map(Number);
        const realMid = new Date(ry, rm - 1, rd);
        const days = [];
        // Список дат колонок: выбранный период из шапки или весь месяц (прежнее поведение).
        const dayList = [];
        if (_extRange) {
            const cur = new Date(_extRange.from + 'T12:00:00Z');
            const end = new Date(_extRange.to + 'T12:00:00Z');
            while (cur <= end) { dayList.push(cur.toISOString().split('T')[0]); cur.setUTCDate(cur.getUTCDate() + 1); }
            const f = _extRange.from.split('-'), t = _extRange.to.split('-');
            currName = (f[0] === t[0] && f[1] === t[1])
                ? _capMonth(new Date(Number(t[0]), Number(t[1]) - 1, 1).toLocaleString('ru', { month: 'long', year: 'numeric' }))
                : `${f[2]}.${f[1]} — ${t[2]}.${t[1]}.${t[0]}`;
        } else {
            for (let d = 1; d <= currDaysInMonth; d++) dayList.push(_dateStr(Y, M + 1, d));
        }
        // Ночной пакет (владелец, 23 ноября 2026): сервер считает день ночью, поэтому сегодняшний (неполный) день и будущие дни в таблице не показываем,
        // последний день вчерашний. Если период целиком сегодня или позже, оставляем как есть, чтобы таблица не осталась пустой.
        const doneDays = dayList.filter((d) => d < realTodayStr);
        if (doneDays.length) dayList.splice(0, dayList.length, ...doneDays);
        for (const date of dayList) {
            const [dy, dm, dd0] = date.split('-').map(Number);
            const dt = new Date(dy, dm - 1, dd0);
            days.push({
                type: 'day', date,
                label: `${String(dd0).padStart(2, '0')}.${String(dm).padStart(2, '0')}`,
                dow: dt.toLocaleString('ru', { weekday: 'short' }),
                isToday: date === realTodayStr,
                isFuture: dt > realMid
            });
        }

        // Cap "today" reference to the last in-range date so past-month views
        // include their full data instead of being clipped by the real date.
        const cappedTodayStr = dayList.length ? dayList[dayList.length - 1] : realTodayStr;
        const todayStr = realTodayStr < cappedTodayStr ? realTodayStr : cappedTodayStr;

        return { mode: 'week', prevName, weeks, currName, days, todayStr, isLive: refDate == null };
    }

    function _buildMonthCalendar(today) {
        const Y = today.getFullYear();
        const todayM = today.getMonth();
        const fromM = Math.min(_settings.monthFrom, _settings.monthTo) - 1;
        const toM = Math.max(_settings.monthFrom, _settings.monthTo) - 1;
        const fromLabel = MONTH_SHORT[fromM] || '';
        const toLabel = MONTH_SHORT[toM] || '';
        const months = [];
        for (let m = fromM; m <= toM; m++) {
            const daysInMonth = new Date(Y, m + 1, 0).getDate();
            const dates = [];
            for (let d = 1; d <= daysInMonth; d++) dates.push(_dateStr(Y, m + 1, d));
            months.push({
                type: 'month',
                month: m + 1,
                year: Y,
                colKey: `${Y}-${String(m + 1).padStart(2, '0')}`,
                date: dates[0],
                label: MONTH_SHORT[m],
                fullName: new Date(Y, m, 1).toLocaleString('ru', { month: 'long' }),
                dayCount: daysInMonth,
                dates,
                isCurrent: todayM === m && today.getFullYear() === Y,
                isFuture: new Date(Y, m, 1) > new Date(Y, todayM, 1),
            });
        }
        return {
            mode: 'month',
            year: Y,
            rangeLabel: `${Y} · ${fromLabel} — ${toLabel}`,
            months,
            quarters: [
                { label: 'II кв.', span: 1 },
                { label: 'III кв.', span: 3 },
                { label: 'IV кв.', span: 3 },
            ],
            weeks: [],
            days: [],
            prevName: '',
            currName: '',
            todayStr: _dateStr(Y, todayM + 1, today.getDate()),
        };
    }

    function _dateStr(y, m, d) {
        return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    }

    function _localDateStr(d) {
        return _dateStr(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }

    /** Календарный день воронки WB (Москва), не UTC ISO. */
    function _wbTodayStr(d) {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Europe/Moscow',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(d instanceof Date ? d : new Date());
    }

    function _wbAddDays(ymd, n) {
        const d = new Date(String(ymd) + 'T12:00:00Z');
        d.setUTCDate(d.getUTCDate() + n);
        return d.toISOString().split('T')[0];
    }

    function _funnelPickNum(obj, keys) {
        if (!obj || typeof obj !== 'object') return null;
        for (const key of keys) {
            const v = obj[key];
            if (v == null || v === '') continue;
            if (typeof v === 'object' && !Array.isArray(v)) {
                const nested = _funnelPickNum(v, ['count', 'qty', 'quantity', 'value', 'orderCount', 'ordersCount']);
                if (nested != null) return nested;
                continue;
            }
            const n = Number(v);
            if (Number.isFinite(n) && n >= 0) return n;
        }
        return null;
    }

    /** WB «Заказы» на карточке = Корзина × Заказы%. Не max со statistics-api. */
    function _funnelImpliedOrders(row) {
        if (!row || typeof row !== 'object') return null;
        const cart = Number(row.basket_count ?? row.cartCount ?? row.addToCartCount ?? 0);
        const conv = Number(row.funnel_order_conv ?? row.cartToOrderConversion ?? 0);
        if (!(cart > 0 && conv > 0)) return null;
        return Math.round(cart * conv / 100);
    }

    function _funnelDayOrders(day) {
        if (!day || typeof day !== 'object') return null;
        const fromField = _funnelPickNum(day, [
            'orderCount', 'ordersCount', 'orders', 'order_count', 'ordered', 'orderCnt',
        ]);
        // Настоящий orderCount воронки совпадает с «Динамикой продаж» WB (сверено 05.10.2026:
        // 12, 11, 17, 22, 26, 31, 5 = 124). Корзина × Заказы% — запасной вариант: процент целый,
        // даёт расхождения (27 вместо 26).
        if (fromField != null) return fromField;
        return _funnelImpliedOrders(day);
    }

    const _FUNNEL_OC = ['orderCount', 'ordersCount', 'orders', 'order_count', 'ordered', 'orderCnt'];
    /** own: строка уже своя копия, правим её на месте. Без лишних копий: это тысячи строк на каждое нажатие в РНП. */
    function _withFunnelOrders(row, own) {
        if (!row) return row;
        // Только день: на сумме недели Корзина×средняя Заказы% завышает итог.
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.date || ''))) return row;
        // Как в «Динамике продаж» WB: настоящий orderCount воронки (funnel_orders),
        // иначе запасной расчёт Корзина × Заказы%.
        const oc = row.funnel_orders ?? row.orderCount;
        let funnel = _funnelPickNum(oc == null ? row : { orderCount: oc }, _FUNNEL_OC);
        if (funnel == null) funnel = oc == null ? _funnelImpliedOrders(row) : _funnelDayOrders({ ...row, orderCount: oc });
        // Сумма заказов тоже из воронки (orderSum), иначе средний чек считается от чужого количества.
        const fSum = Number(row.funnel_orders_sum);
        if (funnel == null && !(fSum > 0)) return row;
        const out = own ? row : { ...row };
        if (fSum > 0) out.orders_sum = fSum;
        if (funnel != null) out.orders_count = funnel;
        return out;
    }

    function _sleep(ms) {
        return new Promise(r => setTimeout(r, ms));
    }

    /** Split [from..to] into chunks of maxDays (WB limit: 7) */
    function _splitDateRange(from, to, maxDays = 7) {
        const chunks = [];
        let cur = new Date(from);
        const end = new Date(to);
        while (cur <= end) {
            const chunkEnd = new Date(cur);
            chunkEnd.setDate(chunkEnd.getDate() + maxDays - 1);
            if (chunkEnd > end) chunkEnd.setTime(end.getTime());
            chunks.push({
                from: _localDateStr(cur),
                to: _localDateStr(chunkEnd),
            });
            cur = new Date(chunkEnd);
            cur.setDate(cur.getDate() + 1);
        }
        return chunks;
    }

    function _weekLabel(dates, weekNum) {
        if (weekNum) return `Нед ${weekNum}`;
        const fmtD = ds => { const p = ds.split('-'); return p[2]; };
        const fmtDM = ds => { const p = ds.split('-'); return `${p[2]}.${p[1]}`; };
        if (dates.length === 1) return fmtDM(dates[0]);
        return `${fmtD(dates[0])}–${fmtDM(dates[dates.length - 1])}`;
    }

    function _buildCols(rawData, art, cal) {
        if (cal.mode === 'month') {
            const allDates = cal.months.flatMap(m => m.dates);
            const totalCol = {
                type: 'total', colKey: 'ytd-total', label: 'ИТОГ', dates: allDates,
                data: _applyColPlans(_derive(_aggWeek(rawData, allDates), art), art, allDates),
            };
            const monthCols = cal.months.map(m => {
                const agg = _derive(_aggWeek(rawData, m.dates), art);
                return { ...m, data: _applyColPlans(agg, art, m.dates) };
            });
            return [totalCol, ...monthCols];
        }
        const weekCols = cal.weeks.map(w => {
            const colKey = w.weekStart || w.dates[0];
            const agg = _derive(_aggWeek(rawData, w.dates), art);
            return { ...w, colKey, data: _applyColPlans(agg, art, w.dates) };
        });
        const allPrevDates = cal.weeks.flatMap(w => w.dates);
        const totalCol = allPrevDates.length ? {
            type: 'total', colKey: 'prev-total', label: 'ИТОГ', dates: allPrevDates,
            data: _applyColPlans(_derive(_aggWeek(rawData, allPrevDates), art), art, allPrevDates),
        } : null;
        const dayCols = cal.days.map(d => {
            const derived = _derive(rawData[d.date] || null, art);
            return { ...d, colKey: d.date, dates: [d.date], data: _applyColPlans(derived, art, [d.date]) };
        });
        return totalCol ? [...weekCols, totalCol, ...dayCols] : [...weekCols, ...dayCols];
    }

    function _sortSizes(a, b) {
        const A = String(a || '');
        const B = String(b || '');
        const ia = SIZE_ORDER.indexOf(A.toUpperCase());
        const ib = SIZE_ORDER.indexOf(B.toUpperCase());
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        const na = parseInt(A, 10);
        const nb = parseInt(B, 10);
        const aNum = /^\d/.test(A) && Number.isFinite(na);
        const bNum = /^\d/.test(B) && Number.isFinite(nb);
        if (aNum && bNum && na !== nb) return na - nb;
        return A.localeCompare(B, 'ru', { numeric: true });
    }

    async function _loadAllStocks(nmIds) {
        if (!nmIds.length) return;
        const snapReq = _loadRequestId();
        const snapCab = _cab;
        try {
            const data = await _fetchAllRows('wb_stocks', [
                { op: 'eq', column: 'cabinet_id', value: _cab },
            ]);
            if (_isStaleLoad(snapReq, snapCab)) return;
            _applyStocksToCache(data, nmIds);
        } catch (e) { console.warn('[RNP] load stocks:', e.message); }
    }

    /** Sum a raw planned metric (JS key, e.g. 'plan_orders') from _planCache
     *  across a list of dates. Returns null when no plan row covers any of
     *  those dates (so the UI can show a blank cell instead of "0"). */
    function _planSum(nmId, dates, jsKey) {
        const col = PLAN_KEY_TO_COLUMN[jsKey];
        const byDate = _planCache[nmId];
        if (!col || !byDate || !dates?.length) return null;
        let sum = 0, any = false;
        dates.forEach(dt => {
            const v = byDate[dt]?.[col];
            if (v != null) { sum += Number(v) || 0; any = true; }
        });
        return any ? sum : null;
    }

    /** План на экране целым числом, вверх (владелец, 28 декабря 2026). 0,05 в запасе: 100 ÷ 7 × 7 не должно стать 101. В базе точное значение. */
    const _planUp = (v) => { const n = Number(v); return n > 0 ? Math.max(1, Math.ceil(n - 0.05)) : n; };
    const _planShow = (v, type) => (type === 'int' ? _planUp(v) : v);

    /** План «Общего», группы или колонки артикула: сумма планов входящих артикулов. ДРР не складывается, его не показываем. */
    function _planOf(art, col, key) {
        if (key === 'plan_drr') return '';
        const ds = col.dates && col.dates.length ? col.dates : [col.colKey];
        const nms = col.byArt && !col.isTotalCol ? [col.art.nm_id] : _rnpVisibleArticles().filter(a => !_activeGroup || _inGroup(a, _activeGroup)).map(a => a.nm_id);
        let sum = 0, any = false;
        nms.forEach(nm => { const v = _planSum(nm, ds, key); if (v != null) { sum += v; any = true; } });
        return any ? sum : '';
    }

    /** Выполнение плана колонки, %: среднее по заказам и продажам; задан один план, берём его; плана нет, пусто. */
    function _planDone(art, col) {
        const p = (k) => Number(art.nm_id < 0 ? _planOf(art, col, k) : _planVal(art, k, col.dates && col.dates.length ? col.dates : [col.colKey])) || 0;
        const r = [['orders_count', 'plan_orders'], ['sales_count', 'plan_sales']].map(([f, k]) => (p(k) > 0 ? (Number(col.data[f]) || 0) / p(k) * 100 : null)).filter(x => x != null);
        return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
    }

    function _planVal(art, key, dates) {
        const ds = Array.isArray(dates) ? dates : [dates];
        const v = _planSum(art.nm_id, ds, key);
        return (v != null && v !== '') ? v : '';
    }

    function _applyColPlans(data, art, dates) {
        const d = data ? { ...data } : {};
        const ds = Array.isArray(dates) ? dates : [dates];
        PLAN_KEYS.forEach(k => {
            const v = _planSum(art.nm_id, ds, k);
            if (v != null) d[k] = v;
        });
        d.plan_orders_pct = d.plan_orders > 0 ? (d.orders_count || 0) / d.plan_orders * 100 : 0;
        d.plan_sales_pct  = d.plan_sales  > 0 ? (d.sales_count  || 0) / d.plan_sales  * 100 : 0;
        return d;
    }

    function _stockTotals(bySize) {
        let wh = 0, tr = 0;
        Object.values(bySize).forEach(x => { wh += x.wh; tr += x.transit; });
        return { wh, tr, total: wh + tr };
    }

    function _emptySizeBucket() {
        return { wh: 0, transit: 0, fbo: { wh: 0, transit: 0 }, fbs: { wh: 0, transit: 0 } };
    }

    function _stockSchemeOf(row) {
        const raw = String(row?.stock_scheme || row?.scheme || '').toLowerCase();
        return raw === 'fbs' || raw === 'mp' ? 'fbs' : 'fbo';
    }

    function _accumSize(bucket, s) {
        const wh = Number(s.quantity || s.quantity_full || s.quantityFull || 0) || 0;
        const transit = (Number(s.in_way_to_client || s.inWayToClient || 0) || 0)
            + (Number(s.in_way_from_client || s.inWayFromClient || 0) || 0);
        const scheme = _stockSchemeOf(s);
        bucket.wh += wh;
        bucket.transit += transit;
        bucket[scheme].wh += wh;
        bucket[scheme].transit += transit;
    }

    function _mergeSizeBucket(into, v) {
        if (!into) into = _emptySizeBucket();
        into.wh += Number(v?.wh) || 0;
        into.transit += Number(v?.transit) || 0;
        into.fbo.wh += Number(v?.fbo?.wh) || 0;
        into.fbo.transit += Number(v?.fbo?.transit) || 0;
        into.fbs.wh += Number(v?.fbs?.wh) || 0;
        into.fbs.transit += Number(v?.fbs?.transit) || 0;
        return into;
    }

    function _viewSizeQty(x) {
        if (!x) return { wh: 0, transit: 0 };
        if (_stockSchemeView === 'fbo') {
            if (x.fbo) return { wh: Number(x.fbo.wh) || 0, transit: Number(x.fbo.transit) || 0 };
            return { wh: Number(x.wh) || 0, transit: Number(x.transit) || 0 };
        }
        if (_stockSchemeView === 'fbs') {
            if (x.fbs) return { wh: Number(x.fbs.wh) || 0, transit: Number(x.fbs.transit) || 0 };
            return { wh: 0, transit: 0 };
        }
        return { wh: Number(x.wh) || 0, transit: Number(x.transit) || 0 };
    }

    function _schemeWhTotals(bySize) {
        let fbo = 0, fbs = 0, fallback = 0, hasSplit = false;
        Object.values(bySize || {}).forEach(x => {
            if (x && (x.fbo || x.fbs)) {
                hasSplit = true;
                fbo += Number(x.fbo?.wh) || 0;
                fbs += Number(x.fbs?.wh) || 0;
            } else {
                fallback += Number(x?.wh) || 0;
            }
        });
        if (!hasSplit) fbo += fallback;
        return { fbo, fbs, total: fbo + fbs };
    }

    function _schemePercents(fbo, fbs) {
        const t = fbo + fbs;
        if (t <= 0) return { fbo: 0, fbs: 0 };
        if (fbs <= 0) return { fbo: 100, fbs: 0 };
        if (fbo <= 0) return { fbo: 0, fbs: 100 };
        let pf = Math.round(fbo / t * 100);
        if (pf === 0) pf = 1;
        if (pf === 100) pf = 99;
        return { fbo: pf, fbs: 100 - pf };
    }

    function _polarXY(cx, cy, r, deg) {
        const a = (deg - 90) * Math.PI / 180;
        return { x: +(cx + r * Math.cos(a)).toFixed(3), y: +(cy + r * Math.sin(a)).toFixed(3) };
    }

    function _donutSlicePath(startPct, endPct, rOut, rIn, cx, cy) {
        const span = endPct - startPct;
        if (span <= 0.05) return '';
        if (span >= 99.95) {
            return `M ${cx} ${cy - rOut} A ${rOut} ${rOut} 0 1 1 ${cx} ${cy + rOut} A ${rOut} ${rOut} 0 1 1 ${cx} ${cy - rOut} M ${cx} ${cy - rIn} A ${rIn} ${rIn} 0 1 0 ${cx} ${cy + rIn} A ${rIn} ${rIn} 0 1 0 ${cx} ${cy - rIn} Z`;
        }
        const start = startPct * 3.6;
        const end = endPct * 3.6;
        const large = span > 50 ? 1 : 0;
        const p1 = _polarXY(cx, cy, rOut, start);
        const p2 = _polarXY(cx, cy, rOut, end);
        const p3 = _polarXY(cx, cy, rIn, end);
        const p4 = _polarXY(cx, cy, rIn, start);
        return `M ${p1.x} ${p1.y} A ${rOut} ${rOut} 0 ${large} 1 ${p2.x} ${p2.y} L ${p3.x} ${p3.y} A ${rIn} ${rIn} 0 ${large} 0 ${p4.x} ${p4.y} Z`;
    }

    function _stockSchemeInnerHTML(art, stockBySize) {
        const sizes = `<div class="rnp-head-sizes-inline">${_buildStockSizeHTML(stockBySize, art)}</div>`;
        if (_isPhone()) return sizes;
        return `${sizes}
          ${_buildStockDonutHTML(stockBySize)}`;
    }

    function _buildStockDonutHTML(bySize) {
        const { fbo, fbs, total } = _schemeWhTotals(bySize);
        const pct = _schemePercents(fbo, fbs);
        const view = _stockSchemeView;
        const shown = view === 'fbo' ? fbo : view === 'fbs' ? fbs : total;
        const rOut = 46, rIn = 28, cx = 50, cy = 50;
        const fboPath = _donutSlicePath(0, pct.fbo, rOut, rIn, cx, cy) || 'M0 0';
        const fbsPath = _donutSlicePath(pct.fbo, 100, rOut, rIn, cx, cy) || 'M0 0';
        const on = (s) => view === s ? ' is-on' : '';
        return `<div class="rnp-stock-donut" data-view="${view}">
          <div class="rnp-stock-donut-chart">
            <svg viewBox="0 0 100 100" aria-label="Остатки FBO и FBS">
              <circle class="rnp-stock-donut-empty" cx="${cx}" cy="${cy}" r="37" fill="none" stroke="var(--border)" stroke-width="16" opacity="${total <= 0 ? '1' : '0'}"></circle>
              <path class="rnp-stock-donut-slice rnp-stock-donut-slice-fbo" d="${fboPath}" fill="var(--rnp-fbo)" onclick="RNP.setStockSchemeView('fbo')" title="FBO · склад WB РФ" opacity="${pct.fbo > 0 ? '1' : '0'}"></path>
              <path class="rnp-stock-donut-slice rnp-stock-donut-slice-fbs" d="${fbsPath}" fill="var(--rnp-fbs)" onclick="RNP.setStockSchemeView('fbs')" title="FBS · склад продавца" opacity="${pct.fbs > 0 ? '1' : '0'}"></path>
              <circle class="rnp-stock-donut-hole" cx="${cx}" cy="${cy}" r="${rIn - 1}" fill="var(--surface-solid)" onclick="RNP.setStockSchemeView('all')"></circle>
            </svg>
            <div class="rnp-stock-donut-center"><b>${shown}</b><span>шт</span></div>
          </div>
          <div class="rnp-stock-donut-legend">
            <button type="button" class="rnp-stock-donut-leg is-fbo${on('fbo')}" onclick="RNP.setStockSchemeView('fbo')" title="Склад WB РФ из отчёта">
              <i></i>
              <span class="rnp-stock-donut-leg-name">FBO</span>
              <span class="rnp-stock-donut-leg-pct">${pct.fbo}%</span>
              <span class="rnp-stock-donut-leg-sub">склад WB РФ</span>
              <span class="rnp-stock-donut-leg-qty">${fbo} шт</span>
            </button>
            <button type="button" class="rnp-stock-donut-leg is-fbs${on('fbs')}" onclick="RNP.setStockSchemeView('fbs')" title="Склад продавца">
              <i></i>
              <span class="rnp-stock-donut-leg-name">FBS</span>
              <span class="rnp-stock-donut-leg-pct">${pct.fbs}%</span>
              <span class="rnp-stock-donut-leg-sub">склады продавца</span>
              <span class="rnp-stock-donut-leg-qty">${fbs} шт</span>
            </button>
            <button type="button" class="rnp-stock-donut-reset${view === 'all' ? ' is-off' : ''}" onclick="RNP.setStockSchemeView('all')">Все склады</button>
          </div>
        </div>`;
    }

    function _patchElHtml(el, html) {
        if (!el || html == null) return;
        if (window.domMorph && typeof window.domMorph.setInner === 'function') {
            window.domMorph.setInner(el, html);
            return;
        }
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        if (el.children.length && el.children.length === tmp.children.length) {
            for (let i = 0; i < el.children.length; i++) _patchSubtree(el.children[i], tmp.children[i]);
            return;
        }
        if (!el.children.length && !tmp.children.length) {
            if (el.textContent !== tmp.textContent) el.textContent = tmp.textContent;
            return;
        }
        el.innerHTML = html;
    }

    function _refreshStockSchemeUI() {
        document.querySelectorAll('.rnp-stock-scheme-wrap').forEach(el => {
            const nm = Number(el.getAttribute('data-nm'));
            const art = _articles.find(a => Number(a.nm_id) === nm) || { nm_id: nm, manual_data: {} };
            const stock = _stockCache[nm] || {};
            _patchElHtml(el, _stockSchemeInnerHTML(art, stock));
        });
        document.querySelectorAll('.rnp-phone-hero-donut').forEach(el => {
            const nm = Number(el.getAttribute('data-nm'));
            const stock = _stockCache[nm] || {};
            _patchElHtml(el, _buildStockDonutHTML(stock));
        });
    }

    function setStockSchemeView(view) {
        const next = (view === 'fbo' || view === 'fbs') ? view : 'all';
        if (_isPhone()) {
            _stockSchemeView = next;
        } else {
            _stockSchemeView = (next !== 'all' && _stockSchemeView === next) ? 'all' : next;
        }
        _refreshStockSchemeUI();
    }

    function _periodSummary(art, rawData, cal) {
        if (cal.mode === 'month') {
            const cur = cal.months.find(m => m.isCurrent)
                || [...cal.months].reverse().find(m => !m.isFuture)
                || cal.months[0];
            if (!cur) return {};
            const dates = cur.dates.filter(d => d <= cal.todayStr);
            const useDates = dates.length ? dates : cur.dates;
            const agg = _aggWeek(rawData, useDates);
            return _applyColPlans(_derive(agg, art), art, useDates);
        }
        const dates = cal.days.map(d => d.date);
        if (!dates.length) return {};
        const agg = _aggWeek(rawData, dates);
        const d = _derive(agg, art);
        return _applyColPlans(d, art, dates);
    }

    function _fmtKpi(val, type) {
        if (val == null || val === '' || isNaN(val)) return '—';
        const n = parseFloat(val);
        if (type === 'pct') return n.toFixed(1).replace('.', ',') + '%';
        if (type === 'som') return Math.round(n).toLocaleString('ru');
        if (type === 'int') return Math.round(n).toLocaleString('ru');
        return String(n);
    }

    function _sparkline(values, w = 36, h = 14) {
        const nums = values.map(v => Number(v) || 0);
        if (!nums.length || nums.every(n => n === 0)) return '<span class="rnp-spark-empty">—</span>';
        const max = Math.max(...nums, 1);
        const min = Math.min(...nums);
        const range = max - min || 1;
        const pts = nums.map((n, i) => {
            const x = (i / Math.max(nums.length - 1, 1)) * (w - 2) + 1;
            const y = h - 2 - ((n - min) / range) * (h - 4);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');
        return `<svg class="rnp-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="var(--green)" stroke-width="1.5" points="${pts}"/></svg>`;
    }

    function _getSize(bySize, sz) {
        const n = _normSize(sz);
        if (bySize[sz]) return bySize[sz];
        if (bySize[n]) return bySize[n];
        const key = Object.keys(bySize).find(k => _normSize(k) === n);
        return key ? bySize[key] : _emptySizeBucket();
    }

    function _sizeCellCls(total) {
        return (Number(total) || 0) > 0 ? 'rnp-size-has' : 'rnp-size-zero';
    }

    // Логистика (товары в пути в WB) и заказ на производство (план пошива) по размерам — вносятся в Товарах.
    let _supply = { cab: null, transit: {}, prod: {} };
    async function _loadSupply() {
        if (!_db || !_cab) return;
        const cab = _cab;
        const [sh, pr] = await Promise.all([
            _db.from('goods_shipments').select('nm_id,size,qty,sizes,status').eq('cabinet_id', cab).eq('in_rnp', true).in('status', ['transit', 'в пути', 'на карго', 'Принято ФФ', 'ЕДЕТ В МСК', 'Маркировка']).range(0, 4999),
            _db.from('production_orders').select('nm_id,size,qty').eq('cabinet_id', cab).in('status', ['plan', 'sewing']).range(0, 4999),
        ]);
        if (cab !== _cab) return;
        const pack = (rows, raw) => {
            const out = {};
            (rows || []).forEach(r => {
                const nm = Number(r.nm_id);
                if (!nm) return;
                const add = (label, q) => { if (q > 0) { (out[nm] = out[nm] || {})[label] = ((out[nm] || {})[label] || 0) + q; } };
                const m = r.sizes && typeof r.sizes === 'object' ? Object.entries(r.sizes) : [];
                if (m.length) m.forEach(([z, q]) => add(raw ? String(z) : _normSize(z), Number(q) || 0));
                else add(_normSize(r.size), Number(r.qty) || 0);
            });
            return out;
        };
        _supply = { cab, transit: pack(sh.data, true), prod: pack(pr.data, false) };
    }
    try {
        window.addEventListener('nr-supply-changed', () => {
            _loadSupply().then(() => { if (_db && _cab && document.getElementById('rnp-sheet-body')) _renderActiveTable(); }).catch(() => {});
        });
    } catch (e) {}
    // Размер из таблицы «В пути» (например «M/44», «2XL/50») → колонка размеров РНП (S/M/L, 44, 42-44).
    function _matchSize(label, sizes) {
        const parts = String(label || '').split('/');
        const letters = _normSize(parts[0]);
        const num = parseInt(parts[1], 10);
        for (const sz of sizes) if (sz === letters) return sz;
        if (Number.isFinite(num)) {
            for (const sz of sizes) if (String(num) === String(sz)) return sz;
            for (const sz of sizes) {
                const m = String(sz).match(/^(\d+)\s*[-–]\s*(\d+)$/);
                if (m && num >= +m[1] && num <= +m[2]) return sz;
            }
        }
        return null;
    }
    function _supplyFor(nm) {
        if (_supply.cab !== _cab) return { transit: null, prod: null };
        return { transit: _supply.transit[Number(nm)] || null, prod: _supply.prod[Number(nm)] || null };
    }

    function _buildStockSizeHTML(bySize, art) {
        const merged = {};
        Object.entries(bySize || {}).forEach(([k, v]) => {
            const nk = _normSize(k);
            if (nk === '—') return;
            merged[nk] = _mergeSizeBucket(merged[nk], v);
        });
        const sup = _supplyFor(art?.nm_id);
        const useSup = _stockSchemeView !== 'fbs';
        const keys = Object.keys(merged);
        let supT = null;
        if (useSup && sup.transit) {
            supT = {};
            Object.entries(sup.transit).forEach(([label, q]) => {
                let t = _matchSize(label, keys.length ? keys : ALL_SIZES);
                if (!t) { t = _normSize(String(label).split('/')[0]); if (!keys.includes(t)) keys.push(t); }
                supT[t] = (supT[t] || 0) + q;
            });
        }
        if (useSup && sup.prod) Object.keys(sup.prod).forEach(k => { if (k !== '—' && !keys.includes(k)) keys.push(k); });
        const sizes = keys.length ? keys.sort(_sortSizes) : ALL_SIZES.slice();
        const supP = useSup && sup.prod ? sup.prod : null;
        const trOf = (sz, x) => supT ? (Number(supT[sz]) || 0) + (supT['—'] && sz === sizes[0] ? Number(supT['—']) || 0 : 0) : x.transit;
        const inProd = supP ? Object.values(supP).reduce((a, b) => a + b, 0) : (Number(art?.manual_data?.in_production) || 0);

        const cell = (sz, v) => {
            const n = Number(v) || 0;
            return `<td class="${_sizeCellCls(n)}" data-rnp-size="${sz}">${n > 0 ? n : 0}</td>`;
        };
        const hdrCell = (sz) => {
            const x = _viewSizeQty(_getSize(merged, sz));
            const t = x.wh + x.transit;
            return `<th class="${_sizeCellCls(t)}">${sz}</th>`;
        };
        const row = (label, rowCls, fn) => {
            const cells = sizes.map(sz => cell(sz, fn(_viewSizeQty(_getSize(merged, sz)), sz)));
            const total = sizes.reduce((s, sz) => s + fn(_viewSizeQty(_getSize(merged, sz)), sz), 0);
            return `<tr class="${rowCls}"><td class="rnp-stock-label">${label}</td>${cells.join('')}<td class="${_sizeCellCls(total)} rnp-stock-total">${total}</td></tr>`;
        };
        const prodCells = sizes.map(sz => { const n = supP ? (Number(supP[sz]) || 0) + (supP['—'] && sz === sizes[0] ? Number(supP['—']) || 0 : 0) : 0; return `<td class="${_sizeCellCls(n)}">${n}</td>`; }).join('');
        const prodRow = `<tr class="rnp-row-prod"><td class="rnp-stock-label">В пошиве</td>${prodCells}<td class="${_sizeCellCls(inProd)} rnp-stock-total">${inProd}</td></tr>`;
        const view = _stockSchemeView;
        const cap = view === 'fbo'
            ? '<div class="rnp-stock-scheme-cap is-fbo">Остатки · FBO · склад WB РФ</div>'
            : view === 'fbs'
                ? '<div class="rnp-stock-scheme-cap is-fbs">Остатки · FBS · склад продавца</div>'
                : '';
        const whLabel = view === 'fbo' ? 'На WB' : view === 'fbs' ? 'На FBS' : 'В стоке';
        const blockCls = view === 'fbo' || view === 'fbs' ? ` rnp-stock-block--${view}` : '';

        return `<div class="rnp-stock-block${blockCls}">
          ${cap}
          <table class="rnp-stock-table">
            <thead><tr>
              <th class="rnp-stock-label"></th>
              ${sizes.map(hdrCell).join('')}
              <th>Σ</th>
            </tr></thead>
            <tbody>
              ${row(whLabel, 'rnp-row-wh', x => x.wh)}
              ${row('В пути', 'rnp-row-tr', (x, sz) => trOf(sz, x))}
              ${row('Общий', 'rnp-row-sum', (x, sz) => x.wh + trOf(sz, x))}
              ${prodRow}
            </tbody>
          </table>
        </div>`;
    }

    function _weekStartStr(dateStr) {
        const d = new Date(dateStr + 'T12:00:00');
        const day = d.getDay();
        const diff = day === 0 ? 6 : day - 1;
        d.setDate(d.getDate() - diff);
        return d.toISOString().split('T')[0];
    }

    function _sectionsForView() {
        const allowed = VIEW_PRESETS[_sectionView];
        if (!allowed) return SECTIONS;
        return SECTIONS.filter(s => allowed.has(s.id));
    }

    function _syncStatus(nmId) {
        const map = _dataCache[nmId] || {};
        const dates = Object.keys(map).sort();
        if (!dates.length) return { level: 'red', label: 'Нет данных' };
        let latestTs = 0;
        let hasOrders = false, hasAds = false, hasFunnel = false;
        dates.forEach(d => {
            const r = map[d];
            if (r.orders_count > 0) hasOrders = true;
            if (r.ad_impressions > 0 || r.ad_spend > 0) hasAds = true;
            if (r.impressions > 0 || r.clicks > 0) hasFunnel = true;
            if (r.updated_at) latestTs = Math.max(latestTs, new Date(r.updated_at).getTime());
        });
        const hours = latestTs ? (Date.now() - latestTs) / 3600000 : 999;
        // Закрытый период (последний день данных давно в прошлом) не «устарел»: за прошлое WB уже ничего не меняет,
        // раньше при просмотре прошлого месяца у всех артикулов горела красная точка «Обновить».
        const lastDay = dates[dates.length - 1], limit = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
        if (lastDay < limit) return hasOrders ? { level: 'green', label: 'Период закрыт' } : { level: 'yellow', label: 'Нет заказов за период' };
        if (hours > 48 || !hasOrders) return { level: 'red', label: 'Обновить' };
        if (hours > 24 || !hasAds || !hasFunnel) return { level: 'yellow', label: 'Частично' };
        return { level: 'green', label: 'Актуально' };
    }

    function _syncDot(level) {
        const t = { red: 'Данные устарели, нажмите «Обновить»', yellow: 'Данные загружены частично', green: 'Данные актуальны' }[level] || '';
        return `<span class="rnp-sync-dot rnp-sync-${level}" title="${t}"></span>`;
    }

    function _buildAlerts(art, stockBySize, kpi) {
        const alerts = [];
        const planDrr = kpi.plan_drr || 0;
        if (planDrr > 0 && (kpi.drr_pct || 0) > planDrr) {
            alerts.push({ type: 'warn', text: `ДРР ${(kpi.drr_pct || 0).toFixed(1)}% > плана ${planDrr}%` });
        } else if ((kpi.drr_pct || 0) > 20) {
            alerts.push({ type: 'warn', text: `ДРР ${(kpi.drr_pct || 0).toFixed(1)}%` });
        }
        ['M', 'S', 'L'].forEach(sz => {
            const x = _getSize(stockBySize, sz);
            if ((x.wh + x.transit) === 0) alerts.push({ type: 'danger', text: `${sz} = 0` });
        });
        if (kpi.plan_orders_pct > 0 && kpi.plan_orders_pct < 80) {
            alerts.push({ type: 'warn', text: `План заказов ${kpi.plan_orders_pct.toFixed(0)}%` });
        }
        if ((kpi.profit || 0) < 0) alerts.push({ type: 'danger', text: 'Убыток' });
        if ((kpi.margin_pct || 0) > 0 && kpi.margin_pct < 10) {
            alerts.push({ type: 'warn', text: `Маржа ${kpi.margin_pct.toFixed(1)}%` });
        }
        return alerts;
    }

    function _alertsHTML(alerts) {
        if (!alerts.length) return '';
        return `<div class="rnp-alerts">${alerts.map(a =>
            `<span class="rnp-alert rnp-alert-${a.type}">${a.text}</span>`).join('')}</div>`;
    }

    async function _loadNotes(nmIds) {
        if (!nmIds.length) return;
        nmIds.forEach(id => { if (!_notesCache[id]) _notesCache[id] = {}; });
        const cab0 = _cab;
        try {
            const cal = _buildCalendar();
            const allDates = _calAllDates(cal);
            const from = allDates[0];
            const to = allDates[allDates.length - 1];
            if (!from || !to) return;
            const CHUNK = 40;
            for (let i = 0; i < nmIds.length; i += CHUNK) {
                const batch = nmIds.slice(i, i + CHUNK);
                const { data, error } = await _db.from('rnp_date_notes')
                    .select('*').eq('cabinet_id', cab0).in('nm_id', batch.map(_noteDbNm))
                    .gte('note_date', from).lte('note_date', to)
                    .order('created_at', { ascending: false });
                if (error) throw error;
                if (cab0 !== _cab) return; // сменили кабинет: кэш заметок уже сброшен, чужие заметки не записываем
                (data || []).forEach(row => {
                    const nm = row.nm_id === -2 ? -1 : row.nm_id;
                    const d = row.note_date;
                    if (!_notesCache[nm]) _notesCache[nm] = {};
                    if (!_notesCache[nm][d]) _notesCache[nm][d] = { text: '', history: [] };
                    const entry = { text: row.note, author: row.author || '—', at: row.created_at, image: row.image_url || '' };
                    _notesCache[nm][d].history.push(entry);
                    if (_notesCache[nm][d].history.length === 1) { _notesCache[nm][d].text = row.note || ''; _notesCache[nm][d].image = row.image_url || ''; } // первая = самая свежая
                });
            }
        } catch (e) {
            console.warn('[RNP] notes from DB, fallback manual_data:', e.message);
            nmIds.forEach(nmId => {
                const art = _articles.find(a => a.nm_id == nmId);
                const notes = art?.manual_data?.notes || {};
                Object.entries(notes).forEach(([d, v]) => {
                    _notesCache[nmId][d] = typeof v === 'string'
                        ? { text: v, history: [{ text: v, author: '—', at: '' }] }
                        : v;
                });
            });
        }
    }

    /** Мини-окно заметки при наведении: полный текст крупно + история. */
    let _notePopEl = null;
    let _notePopTimer = null;
    let _notePopAnchor = null;

    function _hideNotePop() {
        clearTimeout(_notePopTimer);
        if (_noteEditing) return; // в режиме правки окно закрывается только по сохранению или отмене
        // Небольшая задержка: курсор успевает дойти до окна с фото.
        _notePopTimer = setTimeout(() => {
            if (_notePopEl && !_noteEditing && !_notePopEl.matches(':hover')) _notePopEl.classList.remove('is-open');
        }, 180);
    }

    let _noteEditing = false;

    function _noteEsc(t) {
        return String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    }

    function _placeNotePop(anchor) {
        const r = anchor.getBoundingClientRect();
        _notePopEl.classList.add('is-open');
        const w = _notePopEl.offsetWidth, h = _notePopEl.offsetHeight;
        const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
        let top = r.bottom + 6;
        if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
        _notePopEl.style.left = left + 'px';
        _notePopEl.style.top = top + 'px';
    }

    function _ensureNotePop() {
        if (!_notePopEl) {
            _notePopEl = document.createElement('div');
            _notePopEl.className = 'rnp-note-pop';
            document.body.appendChild(_notePopEl);
            // Окно с фото можно навести мышью и нажать на фото: открывается крупно (модалка).
            _notePopEl.addEventListener('mouseenter', () => clearTimeout(_notePopTimer));
            _notePopEl.addEventListener('mouseleave', () => _hideNotePop());
            _notePopEl.addEventListener('click', (e) => {
                const vb = e.target.closest && e.target.closest('[data-note-view-edit],[data-note-view-photo]');
                if (vb && _notePopAnchor && !_noteEditing) {
                    const wantPhoto = vb.hasAttribute('data-note-view-photo');
                    _editNotePop(_notePopAnchor);
                    if (wantPhoto) _notePopEl.querySelector('[data-note-file]')?.click();
                    return;
                }
                const im = e.target.closest && e.target.closest('img[data-lb]');
                if (!im) return;
                const group = [...im.closest('.rnp-note-pop-imgs').querySelectorAll('img[data-lb]')];
                _noteLightbox(group.map(g => g.getAttribute('src')), group.indexOf(im));
            });
        }
        return _notePopEl;
    }

    // В поле image_url несколько фото лежат через перевод строки (старые заметки с одним фото читаются как есть).
    const _NOTE_MAX_IMGS = 4;
    function _noteImgList(val) {
        return String(val || '').split(/\s+/).filter(u => /^https:\/\//.test(u));
    }
    function _noteImgHtml(val) {
        const urls = _noteImgList(val);
        return urls.length ? `<div class="rnp-note-pop-imgs">${urls.map(u => `<img class="rnp-note-thumb" data-lb src="${_noteEsc(u)}" alt="">`).join('')}</div>` : '';
    }

    // Фото к заметке: сжимаем до 1600 px и кладём в bucket rnp-note-images (папка = кабинет).
    async function _noteUpload(file, nm, date) {
        let bmp;
        try { bmp = await createImageBitmap(file); }
        catch (_) { // запасной путь для форматов, которые createImageBitmap не берёт
            bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('формат фото не поддерживается, сохраните как JPG или PNG')); im.src = URL.createObjectURL(file); });
        }
        const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
        cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
        const path = `${_cab}/${nm}/${date}-${Date.now()}.jpg`;
        const { error } = await _db.storage.from('rnp-note-images').upload(path, blob, { contentType: 'image/jpeg' });
        if (error) throw error;
        return _db.storage.from('rnp-note-images').getPublicUrl(path).data.publicUrl;
    }

    // Просмотр фото на весь экран: стрелки, клавиши ← → Esc, свайп на телефоне, клик по фону закрывает.
    function _noteLightbox(urls, start) {
        const list = (urls || []).filter(Boolean);
        if (!list.length) return;
        let i = Math.max(0, Math.min(start || 0, list.length - 1));
        document.querySelector('.rnp-lightbox')?.remove();
        const box = document.createElement('div');
        box.className = 'rnp-lightbox';
        box.innerHTML = `<img class="rnp-lightbox-img" alt=""><button type="button" class="rnp-lightbox-x" data-lb-close aria-label="Закрыть">×</button>${list.length > 1 ? '<button type="button" class="rnp-lightbox-nav is-prev" data-lb-prev aria-label="Назад">‹</button><button type="button" class="rnp-lightbox-nav is-next" data-lb-next aria-label="Вперёд">›</button><div class="rnp-lightbox-count"></div>' : ''}`;
        document.body.appendChild(box);
        const img = box.querySelector('.rnp-lightbox-img');
        const cnt = box.querySelector('.rnp-lightbox-count');
        const show = (n) => { i = (n + list.length) % list.length; img.src = list[i]; if (cnt) cnt.textContent = (i + 1) + ' / ' + list.length; };
        const close = () => { document.removeEventListener('keydown', onKey, true); box.classList.remove('is-on'); setTimeout(() => box.remove(), 160); };
        const onKey = (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); close(); }
            else if (e.key === 'ArrowLeft') show(i - 1);
            else if (e.key === 'ArrowRight') show(i + 1);
        };
        document.addEventListener('keydown', onKey, true);
        let x0 = null;
        box.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
        box.addEventListener('touchend', (e) => {
            if (x0 == null) return;
            const dx = e.changedTouches[0].clientX - x0; x0 = null;
            if (Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1));
        });
        box.addEventListener('click', (e) => {
            if (e.target.closest('[data-lb-prev]')) show(i - 1);
            else if (e.target.closest('[data-lb-next]')) show(i + 1);
            else if (e.target === img) show(i + 1);
            else close();
        });
        show(i);
        requestAnimationFrame(() => box.classList.add('is-on'));
    }

    /** Наведение: текст заметки, фото и кнопки «Редактировать» / «Добавить фото»; окно закрывается, когда курсор ушёл. */
    function _showNotePop(input) {
        if (_noteEditing) return;
        const nm = input.getAttribute('data-nm');
        const date = input.getAttribute('data-date');
        const entry = _notesCache[nm] && _notesCache[nm][date];
        if (!entry || (!entry.text && !entry.image)) return;
        _ensureNotePop();
        _notePopEl.classList.remove('is-edit');
        _notePopEl.classList.add('has-imgs');
        _notePopAnchor = input;
        const [y, m, d] = String(date).split('-');
        const last = (entry.history || [])[0];
        _notePopEl.innerHTML = `<div class="rnp-note-pop-date">${d}.${m}.${y}${last && last.author ? ' · ' + _noteEsc(last.author) : ''}</div>
          ${entry.text ? `<div class="rnp-note-pop-text">${_noteEsc(entry.text)}</div>` : ''}${_noteImgHtml(entry.image)}
          <div class="rnp-note-pop-actions is-view"><button type="button" class="ui-btn ui-btn-secondary" data-note-view-edit><span>Редактировать</span></button><button type="button" class="ui-btn ui-btn-secondary" data-note-view-photo>Добавить фото</button></div>`;
        _placeNotePop(input);
    }

    /** Нажатие: окно остаётся открытым, текст можно править. Сохраняется кнопкой, Ctrl+Enter или при клике вне окна. */
    function _editNotePop(input) {
        const nm = input.getAttribute('data-nm');
        const date = input.getAttribute('data-date');
        const entry = (_notesCache[nm] && _notesCache[nm][date]) || { text: '', history: [] };
        clearTimeout(_notePopTimer);
        _noteEditing = true;
        _ensureNotePop();
        _notePopEl.classList.add('is-edit');
        _notePopEl.classList.remove('has-imgs');
        const [y, m, d] = String(date).split('-');
        _notePopEl.innerHTML = `<div class="rnp-note-pop-date">${d}.${m}.${y} · комментарий</div>
          <textarea class="rnp-note-pop-edit" rows="4" maxlength="2000" placeholder="Что произошло в этот день. Фото: Ctrl+V или значок ниже">${_noteEsc(entry.text)}</textarea>
          <div class="rnp-note-pop-img" data-note-img></div>
          <div class="rnp-note-pop-actions"><button type="button" class="rnp-note-photo-btn" data-note-photo title="Добавить фото (или вставьте Ctrl+V)" aria-label="Добавить фото"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/></svg></button><input type="file" accept="image/*" multiple hidden data-note-file><input type="file" accept="image/*" hidden data-note-file-one><span style="flex:1"></span><button type="button" class="ui-btn ui-btn-secondary" data-note-cancel>Отмена</button><button type="button" class="ui-btn ui-btn-primary" data-note-save>Сохранить</button></div>
          `;
        _placeNotePop(input);
        const ta = _notePopEl.querySelector('textarea');
        ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
        // Фото заметки: уже сохранённые (url) и новые (file + превью), всего не больше _NOTE_MAX_IMGS.
        let imgs = _noteImgList(entry.image).map(url => ({ url }));
        const imgBox = _notePopEl.querySelector('[data-note-img]');
        const paintImg = () => {
            imgBox.innerHTML = imgs.map((it, i) => `<span class="rnp-note-img-wrap"><img class="rnp-note-thumb" data-note-img-open="${i}" src="${_noteEsc(it.prev || it.url)}" alt=""><button type="button" class="rnp-note-img-edit" data-note-img-edit="${i}" aria-label="Заменить фото" title="Заменить фото"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button type="button" data-note-img-del="${i}" aria-label="Убрать фото" title="Убрать фото">×</button></span>`).join('');
        };
        const addFiles = (files) => {
            for (const f of [...(files || [])]) {
                if (!f || !/^image\//.test(f.type)) continue;
                if (imgs.length >= _NOTE_MAX_IMGS) {
                    window.NrNotify?.push?.({ title: 'Не больше ' + _NOTE_MAX_IMGS + ' фото', key: 'rnp-note-img-max' });
                    break;
                }
                imgs.push({ file: f, prev: URL.createObjectURL(f) });
            }
            paintImg();
        };
        paintImg();
        ta.addEventListener('paste', (ev) => {
            const files = [...(ev.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile());
            if (files.length) { ev.preventDefault(); addFiles(files); }
        });
        _notePopEl.ondragover = (ev) => ev.preventDefault();
        _notePopEl.ondrop = (ev) => { ev.preventDefault(); addFiles(ev.dataTransfer?.files); };
        _notePopEl.querySelector('[data-note-file]').onchange = (ev) => { addFiles(ev.target.files); ev.target.value = ''; };
        let replaceIdx = -1;
        _notePopEl.querySelector('[data-note-file-one]').onchange = (ev) => {
            const f = ev.target.files[0]; ev.target.value = '';
            if (!f || !/^image\//.test(f.type) || !imgs[replaceIdx]) return;
            if (imgs[replaceIdx].prev) URL.revokeObjectURL(imgs[replaceIdx].prev);
            imgs[replaceIdx] = { file: f, prev: URL.createObjectURL(f) };
            paintImg();
        };
        const close = async (save) => {
            if (!_noteEditing) return;
            _noteEditing = false;
            document.removeEventListener('mousedown', outside, true);
            const val = ta.value;
            _notePopEl.classList.remove('is-open', 'is-edit');
            if (save) {
                const urls = [];
                for (const it of imgs) {
                    if (it.url) { urls.push(it.url); continue; }
                    try { urls.push(await _noteUpload(it.file, nm, date)); }
                    catch (e) { console.warn('[RNP] note image:', e.message); window.NrNotify?.push?.({ title: 'Фото не загрузилось', detail: e.message, key: 'rnp-note-img' }); }
                }
                imgs.forEach(it => it.prev && URL.revokeObjectURL(it.prev));
                const imgUrl = urls.join('\n');
                await saveNote(nm, date, val, imgUrl);
                const cell = document.querySelector(`.rnp-note-input[data-nm="${nm}"][data-date="${date}"]`);
                if (cell) {
                    const has = !!val.trim() || !!imgUrl;
                    cell.classList.toggle('has-note', has);
                    cell.innerHTML = has ? _NOTE_ICON : '+';
                }
            }
        };
        const outside = (ev) => { if (!_notePopEl.contains(ev.target) && !ev.target.closest('.rnp-lightbox')) close(true); };
        document.addEventListener('mousedown', outside, true);
        _notePopEl.onclick = (ev) => {
            if (ev.target.closest('[data-note-photo]')) _notePopEl.querySelector('[data-note-file]').click();
            else if (ev.target.closest('[data-note-img-open]')) _noteLightbox(imgs.map(it => it.prev || it.url), Number(ev.target.closest('[data-note-img-open]').getAttribute('data-note-img-open')));
            else if (ev.target.closest('[data-note-img-edit]')) { replaceIdx = Number(ev.target.closest('[data-note-img-edit]').getAttribute('data-note-img-edit')); _notePopEl.querySelector('[data-note-file-one]').click(); }
            else if (ev.target.closest('[data-note-img-del]')) { imgs.splice(Number(ev.target.closest('[data-note-img-del]').getAttribute('data-note-img-del')), 1); paintImg(); }
            else if (ev.target.closest('[data-note-save]')) close(true);
            else if (ev.target.closest('[data-note-cancel]')) close(false);
        };
        ta.onkeydown = (ev) => {
            if (ev.key === 'Escape') close(false);
            else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) close(true);
        };
    }

    // ─── Подсказки «как считается» при наведении на название метрики ───
    const METRIC_HELP = {
        orders_count: ['Заказы', 'Количество заказов за день из воронки WB (orderCount), как в «Динамике продаж». Нажми на название строки — снизу раскроются заказы FBS (склад продавца) и FBO (склад WB).'],
        orders_sum: ['Сумма заказов', 'Сумма заказов за день из воронки WB (orderSum), в сомах.'],
        spp_pct: ['СПП %', 'Скидка постоянного покупателя WB: средняя по заказам дня.'],
        sales_count: ['Продажи', 'Выкупы из финотчёта WB: штуки со строкой «Продажа». Компенсации за возврат не считаются. Нажми на название строки — снизу раскроются продажи FBS и FBO.'],
        sales_sum: ['Сумма продаж', 'Цена продажи с учётом скидок WB × штуки из финотчёта.'],
        sales_net: ['Сумма продаж − возврат', 'Реальная реализация: сумма продаж минус сумма возвратов по той же цене продавца. WB из финотчёта, день возврата тот, в который WB его провёл. Строка «Реализация» ниже считается от цены, которую заплатил покупатель, поэтому она меньше.'],
        avg_check: ['Средний чек', 'Сумма заказов ÷ количество заказов.'],
        price_base: ['Цена до скидки', 'Цена продавца до скидки (зачёркнутая), из заказов WB. В дни без заказов — последняя известная.'],
        disc_pct: ['Скидка продавца', 'Скидка продавца в % из заказов WB. Зелёным отмечены дни, когда она менялась.'],
        price_disc: ['Цена со скидкой', 'Цена после скидки продавца, до СПП, из заказов WB.'],
        price_spp: ['Цена с СПП', 'Цена, по которой купили на сайте WB (с СПП), из заказов. Совпадает с ценой под скидкой в кабинете WB.'],
        transit_count: ['В доставке', 'Ozon: отправления, которые уже едут к покупателю или ждут его в пункте выдачи. Часть из них купят, часть отменят: по вашим заказам покупают около 27%. В «Продажи» они не входят, пока покупатель не заберёт.'],
        cancels_count: ['Отказы', 'Невыкуп: покупатель не забрал заказ, товар поехал обратно. Из финотчёта WB — строки логистики «От клиента при отмене».'],
        buyout_fin_pct: ['Процент выкупа', 'Из финотчёта WB: продажи ÷ (продажи + отказы + возвраты) × 100.'],
        returns_count: ['Возвраты', 'Товар выкупили и потом вернули. Из финотчёта WB — строки «Возврат».'],
        avg_check_sales: ['Средний чек продаж', 'Сумма продаж ÷ продажи.'],
        giveaways: ['Раздачи', 'Вводится вручную: сколько штук ушло в раздачи.'],
        plan_orders: ['План заказов', 'Вводится вручную по дням.'],
        plan_sales: ['План продаж', 'Вводится вручную по дням. Пока пустой.'],
        plan_fulfillment_pct: ['Процент выполнения плана', 'Среднее из выполнения плана по заказам и по продажам; если задан один план — он.'],
        plan_orders_pct: ['Выполнение плана заказов', 'Заказы ÷ план заказов × 100.'],
        plan_sales_pct: ['Выполнение плана продаж', 'Продажи ÷ план продаж × 100.'],
        clicks: ['Переходы в карточку', 'Сколько раз открыли карточку (openCount из воронки WB). Показов карточки WB не отдаёт.'],
        organic_imp_pct: ['Органика переходов %', '100% минус доля переходов с рекламы.'],
        ad_imp_pct: ['Доля переходов с рекламы %', 'Клики РК ÷ все переходы в карточку × 100.'],
        plan_impressions: ['План переходов', 'Вводится вручную.'],
        basket_pct: ['Корзина %', 'Добавили в корзину ÷ переходы в карточку × 100.'],
        basket_count: ['Корзина', 'Количество добавлений в корзину за день (воронка WB).'],
        orders_conv_pct: ['Заказы %', 'Конверсия корзина → заказ из воронки WB; если её нет — заказы ÷ корзина.'],
        cro_pct: ['CR0 %', 'Заказы ÷ переходы в карточку × 100.'],
        competitor_basket: ['% Корзина конкурентов', 'Вводится вручную для сравнения.'],
        competitor_orders: ['% Заказов конкурентов', 'Вводится вручную для сравнения.'],
        competitor_cro: ['% CR0 конкурентов', 'Вводится вручную для сравнения.'],
        competitor_ctr: ['% CTR конкурентов', 'Вводится вручную для сравнения.'],
        ad_impressions: ['Показы с РК', 'Показы рекламных кампаний по артикулу из статистики продвижения WB.'],
        ad_clicks: ['Клики РК', 'Клики рекламных кампаний по артикулу.'],
        plan_clicks: ['План кликов из РК', 'Вводится вручную.'],
        ad_ctr: ['CTR РК %', 'Клики РК ÷ показы РК × 100.'],
        ad_cro: ['CR', 'Доля кликов, после которых покупатели заказали товар: заказы с РК ÷ клики РК × 100%.'],
        ad_cpc: ['CPC', 'Средняя стоимость клика: расход РК ÷ клики РК, сом.'],
        ad_basket: ['Корзин с РК', 'Добавления в корзину из рекламы.'],
        ad_orders: ['Заказов с РК', 'Заказы, которые WB засчитал рекламе.'],
        ad_cpo: ['CPO', 'Средняя стоимость одного заказа с рекламы: расход всех РК ÷ заказы с РК, сом. Если РК не запускалась — 0.'],
        ad_cpm: ['CPM', 'Средняя стоимость 1 000 показов: расход РК ÷ показы РК × 1000, сом.'],
        ad_roas: ['ROAS', 'Сумма заказов с рекламы ÷ расход РК. Сумма берётся из статистики WB по РК.'],
        ad_charged: ['Списание рекламы', 'Сколько площадка удержала за рекламу в этот день. WB списывает раз в неделю, обычно в воскресенье (на стыке месяцев два раза), и прибыль уменьшается только в этот день. У артикула это его доля: по расходу его кампаний за ту же неделю. Дневной расход смотрите в «Показателях РК».'],
        ad_spend: ['Расход', 'Расход рекламных кампаний за день из статистики продвижения, сом. На «К выводу» и прибыль не влияет: деньги вычитаются строкой «Списание рекламы».'],
        plan_ad_spend: ['Расход план', 'Вводится вручную.'],
        plan_drr: ['ДРР % план', 'Вводится вручную.'],
        drr_pct: ['ДРР %', 'Расход РК ÷ сумма заказов × 100.'],
        drr_sales_pct: ['ДРРп %', 'Расход РК ÷ сумма продаж × 100. Доля рекламных расходов в выручке со всех продаж товара (реклама + органика).'],
        return_pct: ['Процент возврата', 'Возвраты ÷ (продажи + возвраты) × 100 по финотчёту WB.'],
        buyout_pct: ['Выкуп %', 'Продажи ÷ заказы × 100, как у WB. За один день может быть больше 100%: выкупают заказы прошлых дней.'],
        logistics_per_unit: ['Логистика на ед', 'Вся логистика из финотчёта ÷ проданные штуки, сом.'],
        log_to_pvz_avg: ['Ср. логистика до ПВЗ', 'Сумма доставок «К клиенту» (при продаже и при отмене) ÷ число таких доставок, сом.'],
        logistics_pct: ['Логистика %', 'Логистика ÷ сумма продаж × 100. За неделю и месяц — взвешено по продажам.'],
        storage_pct: ['Хранение %', 'Хранение ÷ сумма продаж × 100.'],
        wb_share_pct: ['Все допы ВБ + ДРР %', 'Комиссия + логистика + хранение + реклама, всё в % от продаж.'],
        realization: ['Реализация (WB)', 'Сумма по строкам продаж минус возвраты из финотчёта WB.'],
        delivery_sum: ['Доставка (WB)', 'Логистика WB за день из финотчёта: до покупателя, возвраты, невыкупы.'],
        penalty_sum: ['Штрафы', 'Штрафы WB из финотчёта.'],
        storage_sum: ['Хранение (сверено)', 'Платное хранение WB; детальный отчёт сверен с финотчётом. Нажми на название — снизу FBS и FBO (на складе продавца WB хранение не берёт, поэтому FBS = 0).'],
        acceptance_sum: ['Обработка товара (WB)', 'Стоимость обработки товара из ежедневного отчёта реализации WB (по кабинету).'],
        wb_balance: ['Баланс WB (итого)', 'Баланс продавца WB на конец дня (виджет «Баланс» на главной странице кабинета). Снимок записывается раз в сутки и дальше не меняется; история копится с первого дня записи.'],
        wb_for_withdraw: ['Доступно к выводу', 'Сколько из баланса можно вывести на конец дня.'],
        comm_after: ['Комиссия после баллов', 'Комиссия Ozon за вычетом баллов за скидки и корректировки вознаграждения: Ozon сначала зачитывает их в комиссию. Если баллов больше комиссии, остаток идёт в доставку и услуги (строка «Остаток баллов»). «К выводу» от этого не меняется. Баллы появляются в отчёте Ozon после закрытия периода, поэтому за свежие дни пока 0.'],
        op_expense: ['Операционные расходы', 'Ниже по статьям видно, куда ушло. «Общие на кабинет» в группе и у артикула показаны для справки, из их прибыли не вычтены. Нажмите на день и внесите сумму: раздачи, реклама, зарплата, аренда, прочее. У артикула это его собственный расход, в «Общем» все расходы кабинета. Те же суммы стоят в «Финансовом отчёте».'],
        net_profit: ['Чистая прибыль', 'Прибыль минус операционные расходы.'],
        ozon_payout: ['Выплата Ozon, с', 'Выплаты вносятся вручную: дата отправки выплаты и сумма в сомах из кабинета Ozon (Финансы → Выплаты). Впишите сумму в ячейку нужного дня. Баланс в этой же таблице пересчитан в сомы по курсу дня.'],
        ozon_balance: ['Баланс Ozon, ₽', 'Баланс продавца Ozon на конец дня в рублях, как «Текущий баланс» в кабинете Ozon Seller (без пересчёта в сомы). Это снимок, он записывается раз в сутки (около 03:20 по Бишкеку) и дальше не меняется, а в кабинете Ozon баланс живой, поэтому днём цифры могут отличаться. История копится с первого дня записи, дни без снимка показаны прочерком.'],
        ozon_opening: ['На начало месяца, ₽', 'Баланс Ozon на начало месяца в рублях по данным Ozon. Ozon не отдаёт сумму «Доступно к выводу», поэтому здесь, как и на дашборде, показан баланс на начало месяца.'],
        wb_commission: ['Комиссия WB и вычеты с продаж', 'Реализация − эквайринг − (к перечислению без компенсаций). Всё, что WB удержал с цены продажи: комиссия, скидки по программам и прочие вычеты.'],
        acquiring_sum: ['Эквайринг', 'Комиссия за приём платежей (acquiring_fee) по продажам минус возвраты. Уже вычтена в «К перечислению».'],
        compensation_sum: ['Компенсации WB (плюс)', 'Добровольные компенсации при возврате. Входят в «К перечислению».'],
        additional_sum: ['Доплаты WB (плюс)', 'Дополнительные выплаты WB из финотчёта; прибавляются при расчёте «К выводу».'],
        to_withdraw: ['К выводу', 'По всему кабинету, как «Итого к оплате» в отчёте реализации WB: к перечислению + доплаты − доставка − хранение − обработка − штрафы − прочие удержания. Считается по всему кабинету.'],
        other_disp: ['Прочие удержания', 'Приёмка и обработка вместе с удержаниями маркетплейса по финотчёту (подписки, утилизация, услуги поставок и т. п.) минус доплаты и компенсации. Расход показывается положительным числом. У Ozon эквайринг входит в комиссию.'],
        deduction_sum: ['Прочие удержания', 'Удержания WB по артикулу из финотчёта (реклама WB на уровне кабинета сюда не входит).'],
        cost_price_val: ['Себестоимость', '(Продажи − возвраты) × себестоимость единицы из карточки артикула.'],
        to_transfer: ['К перечислению', 'Сколько WB переводит вам за проданные штуки этого артикула, до логистики, хранения, штрафов и рекламы: реализация минус комиссия и эквайринг (по финотчёту).'],
        to_transfer_unit: ['От WB на единицу', 'К перечислению от WB ÷ проданные штуки: сколько WB отдаёт с одной вещи до всех расходов.'],
        acq_pct: ['Эквайринг %', 'Доля эквайринга (комиссия банка за приём платежей) от реализации: эквайринг ÷ реализация × 100.'],
        comm_pct_real: ['Комиссия %', 'Процент комиссии WB от цены продавца (цена после вашей скидки, до скидок WB): (цена продавца − эквайринг − к перечислению) ÷ цена продавца. В него входит и процент ваших опций из «Конструктора тарифов». Это не сумма «Комиссии» ÷ «Реализации»: реализация считается по цене покупателя, она ниже.'],
        net_payout_unit: ['К выводу на единицу', 'К выводу ÷ проданные штуки: сколько остаётся с одной вещи после всех расходов WB, до себестоимости.'],
        net_payout: ['К выводу', 'Реализация − комиссия − эквайринг − логистика − хранение − приёмка − штрафы − прочие удержания − реклама (− фулфилмент и налог, если включены). Себестоимость ещё не вычтена: она идёт следующей строкой, затем прибыль.'],
        tax_sum: ['Налог', 'Ставка из «Настройки РНП → Налог» × сумма к выводу за день (до налога). Вне дат, указанных в настройках, налог 0.'],
        profit: ['Прибыль', 'К перечислению − логистика − хранение − штрафы − удержания − себестоимость − расход РК − прочие расходы. Всё в сомах.'],
        profit_per_unit: ['Прибыль на 1 ед', 'Прибыль ÷ проданные штуки.'],
        margin_pct: ['Маржинальность %', 'Прибыль ÷ «К перечислению» × 100.'],
        roi_pct: ['Рентабельность %', 'Прибыль ÷ себестоимость × 100.'],
    };

    function _bindMetricHelp() {
        if (document.documentElement.dataset.rnpMetricHelp) return;
        document.documentElement.dataset.rnpMetricHelp = '1';
        let tip = null, timer = null;
        const hide = () => { clearTimeout(timer); if (tip) tip.classList.remove('is-on'); };
        document.addEventListener('pointerdown', hide, true); // нажали или вводим план: подсказка не закрывает цифры
        document.addEventListener('mouseover', (e) => {
            // Родные чёрные подсказки браузера в РНП заменяем на одну общую: title → data-rnp-tip.
            const t = e.target && e.target.closest && e.target.closest('#tab-rnp [title]');
            if (t) { t.setAttribute('data-rnp-tip', t.getAttribute('title')); t.removeAttribute('title'); }
            const cell = e.target && e.target.closest && e.target.closest('[data-rnp-help],[data-rnp-tip]');
            if (!cell) { hide(); return; } // строку перерисовали под курсором: mouseout не приходит
            const h = cell.hasAttribute('data-rnp-help') ? METRIC_HELP[cell.getAttribute('data-rnp-help')]
                : ['', cell.getAttribute('data-rnp-tip') || ''];
            if (!h || !h[1]) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (!cell.isConnected) return;
                if (!tip) {
                    tip = document.createElement('div');
                    tip.className = 'rnp-help-tip';
                    tip.setAttribute('role', 'tooltip');
                    document.body.appendChild(tip);
                }
                tip.innerHTML = '<b></b><span></span>';
                tip.firstChild.textContent = h[0];
                tip.firstChild.hidden = !h[0];
                tip.lastChild.textContent = h[1];
                const r = cell.getBoundingClientRect();
                tip.style.left = '0px'; tip.style.top = '0px';
                const w = Math.min(300, window.innerWidth - 24);
                tip.style.maxWidth = w + 'px';
                const tw = tip.offsetWidth, th = tip.offsetHeight;
                // Под названием метрики, слева по краю ячейки — строка с цифрами остаётся открытой.
                const left = Math.min(Math.max(12, r.left), window.innerWidth - tw - 12);
                const top = (r.bottom + 6 + th > window.innerHeight - 12)
                    ? Math.max(12, r.top - th - 6)
                    : r.bottom + 6;
                tip.style.left = left + 'px'; tip.style.top = top + 'px';
                requestAnimationFrame(() => tip.classList.add('is-on'));
            }, 220);
        });
        document.addEventListener('mouseout', (e) => {
            if (e.target && e.target.closest && e.target.closest('[data-rnp-help],[data-rnp-tip]')) hide();
        });
        window.addEventListener('scroll', hide, true);
    }

    function _bindNotePop() {
        _bindMetricHelp();
        if (document.documentElement.dataset.rnpNotePop) return;
        document.documentElement.dataset.rnpNotePop = '1';
        document.addEventListener('mouseover', (e) => {
            const inp = e.target && e.target.closest && e.target.closest('.rnp-note-input');
            if (!inp) return;
            clearTimeout(_notePopTimer);
            _notePopTimer = setTimeout(() => _showNotePop(inp), 160);
        });
        document.addEventListener('mouseout', (e) => {
            if (e.target && e.target.closest && e.target.closest('.rnp-note-input')) _hideNotePop();
        });
        document.addEventListener('click', (e) => {
            const inp = e.target && e.target.closest && e.target.closest('.rnp-note-input');
            if (inp) { e.preventDefault(); _editNotePop(inp); }
        });
    }

    function _noteTip(nmId, date) {
        const h = _notesCache[nmId]?.[date]?.history || [];
        if (!h.length) return '';
        return h.slice(0, 5).map(x => {
            const when = x.at ? new Date(x.at).toLocaleString('ru') : '';
            return `${x.text} (${x.author}${when ? ', ' + when : ''})`;
        }).join('\n');
    }

    async function saveNote(nmId, date, text, image) {
        const t = (text || '').trim();
        const img = String(image || '');
        const art = Number(nmId) === -1 ? CABINET_ART : _articles.find(a => a.nm_id == nmId);   // -1 — заметки «Общего» по кабинету
        if (!art) return;
        // Не пишем в базу, если текст не изменился; пустой текст очищает заметку дня.
        if (t === String(_notesCache[nmId]?.[date]?.text || '').trim() && img === String(_notesCache[nmId]?.[date]?.image || '')) return;
        try {
            const { error } = await _db.from('rnp_date_notes').insert({
                cabinet_id: _cab, nm_id: _noteDbNm(nmId), note_date: date,
                note: t, author: _userEmail || 'user', image_url: img || null
            });
            if (error) throw error;
        } catch (e) {
            if (Number(nmId) === -1) { _nrDialog('Заметка не сохранена', String((e && e.message) || e)); return; }
            const md = { ...(art.manual_data || {}) };
            if (!md.notes) md.notes = {};
            const prev = md.notes[date];
            const history = (prev?.history || []).slice();
            history.unshift({ text: t, author: _userEmail || '—', at: new Date().toISOString() });
            md.notes[date] = { text: t, history };
            if (!(await _updateArticle(nmId, { manual_data: md }))) { _failToast('Заметка не записана, введите ещё раз.'); return; }
        }
        if (!_notesCache[nmId]) _notesCache[nmId] = {};
        const hist = _notesCache[nmId][date]?.history || [];
        hist.unshift({ text: t, author: _userEmail || '—', at: new Date().toISOString(), image: img });
        _notesCache[nmId][date] = { text: t, image: img, history: hist };
    }

    function _needsWideHead(cal) {
        return !!(cal && cal.mode === 'week' && !(cal.weeks && cal.weeks.length) && !_isNarrow());
    }

    function _leftFrozenSpan(cal) {
        if (_isNarrow()) return 2;
        if (cal.mode === 'month') return 3;
        if (cal.weeks.length) return 2 + cal.weeks.length + 1;
        return 2;
    }

    function _sheetDataColCount(cal) {
        if (cal.mode === 'month') return 1 + (cal.months?.length || 0);
        const weeks = cal.weeks?.length || 0;
        return weeks + (weeks ? 1 : 0) + (cal.days?.length || 0) + (cal._ahead || 0);
    }

    function _sheetMinWidthPx(cal) {
        const unit = cal.mode === 'month' ? MONTH_COL_W : _dayColW();
        return _metricW() + _sparkW() + _sheetDataColCount(cal) * unit;
    }

    function _headMarqueeSpan(cal) {
        if (cal.mode === 'month') {
            const months = cal.months?.length || 0;
            return _isNarrow() ? months + 1 : months;
        }
        const data = _sheetDataColCount(cal);
        if (_isNarrow()) return data;
        return cal.days?.length || 0;
    }

    function _colgroupHTML(cal, extra = 0) {
        const unit = cal.mode === 'month' ? MONTH_COL_W : _dayColW();
        const n = _sheetDataColCount(cal) + extra;
        let html = `<colgroup><col style="width:${_metricW()}px"><col style="width:${_sparkW()}px">`;
        for (let i = 0; i < n; i++) html += `<col style="width:${extra && i === n - 1 - (cal._ahead || 0) && _isPhone() ? PHONE_TOTAL_W : unit}px">`;
        return `${html}</colgroup>`;
    }

    function _sheetTableClass(extra) {
        return `rnp-sheet-table${extra || ''}${_isNarrow() ? ' rnp-sheet-table--swipe' : ''}`;
    }

    function _timelinePeriods(art, cal) {
        const saved = art?.manual_data?.strategy_timeline;
        if (Array.isArray(saved) && saved.length) {
            return saved.map((p, i) => ({
                galleryIdx: p.galleryIdx ?? p.idx ?? i,
                label: (p.label || '').trim(),
                from: p.from || p.start || p.date,
                to: p.to || p.end || p.from || p.date,
            })).filter(p => p.from);
        }
        const slots = _gallerySlots(art);
        const idxMap = [1, 2, 3, 4, 5];
        if (cal.mode === 'month') {
            const months = cal.months || [];
            if (!months.length) return [];
            const bounds = [[0, 0], [1, 1], [2, 2], [3, 4], [5, 6]];
            return bounds.map(([a, b], i) => ({
                galleryIdx: idxMap[i] ?? i,
                label: (slots[idxMap[i]]?.comment || STRATEGY_TABS[idxMap[i]]?.label || '').trim(),
                from: months[Math.min(a, months.length - 1)]?.colKey,
                to: months[Math.min(b, months.length - 1)]?.colKey,
            })).filter(p => p.from && p.label);
        }
        const days = cal.days;
        if (!days.length) return [];
        const n = days.length;
        const bounds = [
            [0, Math.min(10, n - 1)],
            [Math.min(11, n - 1), Math.min(14, n - 1)],
            [Math.min(15, n - 1), Math.min(19, n - 1)],
            [Math.min(20, n - 1), Math.min(24, n - 1)],
            [Math.min(25, n - 1), n - 1],
        ];
        return bounds.map(([a, b], i) => ({
            galleryIdx: idxMap[i] ?? i,
            label: (slots[idxMap[i]]?.comment || STRATEGY_TABS[idxMap[i]]?.label || '').trim(),
            from: days[Math.min(a, n - 1)]?.date,
            to: days[Math.min(b, n - 1)]?.date,
        })).filter(p => p.from && p.label && p.from <= p.to);
    }

    function _buildDaySpanCells(cal, periods, renderSpan, renderGap) {
        const parts = [];
        let i = 0;
        while (i < cal.days.length) {
            const date = cal.days[i].date;
            const period = periods.find(p => p.from && date >= p.from && date <= p.to);
            if (period && date === period.from) {
                let endIdx = i;
                while (endIdx < cal.days.length && cal.days[endIdx].date <= period.to) endIdx++;
                if (endIdx <= i) {
                    parts.push(renderGap(cal.days[i], i));
                    i++;
                    continue;
                }
                parts.push(renderSpan(period, endIdx - i, i));
                i = endIdx;
            } else {
                parts.push(renderGap(cal.days[i], i));
                i++;
            }
        }
        return parts.join('');
    }

    function _buildTestCardHTML(art, period) {
        const gi = period.galleryIdx ?? 0;
        const photoIdx = period.photoIdx ?? (gi + 2);
        const label = (period.label || '').replace(/"/g, '&quot;');
        const img = _imgHtml(art, 'rnp-test-img', 'c516x688', '', photoIdx, true);
        return `<div class="rnp-test-card" data-gallery-idx="${gi}" data-photo-idx="${photoIdx}" title="${label || 'Открыть фото'}" onclick="RNP.openPhoto(this)">
          <div class="rnp-test-photo">${img}</div>
        </div>`;
    }

    function _buildMarqueeHTML(art, cal, opts) {
        let cards = '';
        if (opts && opts.allPhotos) {
            cards = Array.from({ length: GALLERY_PHOTO_COUNT }, (_, i) =>
                _buildTestCardHTML(art, { galleryIdx: i, photoIdx: i + 1, label: '' })
            ).join('');
        } else {
            const periods = _timelinePeriods(art, cal);
            if (!periods.length) {
                return '<div class="rnp-head-marquee-pin"><div class="rnp-marquee-empty">—</div></div>';
            }
            cards = periods.map(p => _buildTestCardHTML(art, p)).join('');
        }
        return `<div class="rnp-head-marquee-pin"><div class="rnp-marquee-wrap">
          <div class="rnp-marquee-track">${cards}</div>
        </div></div>`;
    }

    function _sheetVarsStyle(cal) {
        const minW = _sheetMinWidthPx(cal);
        return `width:${minW}px;min-width:${minW}px;--rnp-frozen-left:${_leftFrozenPx(cal)}px;--rnp-metric-w:${_metricW()}px;--rnp-spark-w:${_sparkW()}px;--rnp-day-w:${_dayColW()}px;--rnp-month-w:${MONTH_COL_W}px`;
    }

    function _setCssVar(el, name, value) {
        if (!el) return;
        if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    }

    function _setInlineLeft(el, px) {
        const next = `${Math.round(px)}px`;
        if (el.style.left !== next) el.style.left = next;
    }

    /** Ширина колонок дня под выбранный шрифт и размер (на месте, без пересборки таблицы; для телефона и «месяцев» не трогаем). */
    function _applyDayColW() {
        if (_isPhone()) return;
        const w = _dayColW();
        document.querySelectorAll('.rnp-sheet-table:not(.rnp-sheet-table--months)').forEach(t => {
            const cols = [...t.querySelectorAll(':scope > colgroup > col')];
            if (cols.length < 3) return;
            const total = (parseFloat(cols[0].style.width) || 0) + (parseFloat(cols[1].style.width) || 0) + (cols.length - 2) * w;
            for (let i = 2; i < cols.length; i++) { if (cols[i].style.width !== w + 'px') cols[i].style.width = w + 'px'; }
            if (t.style.width !== total + 'px') { t.style.width = total + 'px'; t.style.minWidth = total + 'px'; }
            _setCssVar(t, '--rnp-day-w', w + 'px');
        });
    }

    /** Липкие недели/ИТОГ только по константам. Нельзя писать offsetWidth/Height
     *  шапки обратно в CSS — KPI и фотолента тогда растут сами по себе. */
    function _syncFrozenPane(root) {
        const scope = root || document;
        const phone = _isNarrow();
        scope.querySelectorAll('.rnp-sheet-table').forEach(table => {
            const scroll = table.closest('.rnp-table-scroll');
            const metricW = _metricW();
            const sparkW = _sparkW();
            _setCssVar(table, '--rnp-metric-w', metricW + 'px');
            _setCssVar(table, '--rnp-spark-w', sparkW + 'px');
            _setCssVar(table, '--rnp-day-w', _dayColW() + 'px');
            _applyDayColW();

            if (phone) {
                const frozen = metricW + sparkW;
                _setCssVar(table, '--rnp-frozen-left', `${frozen}px`);
                if (scroll) _setCssVar(scroll, '--rnp-frozen-left', `${frozen}px`);
                const prev = table.querySelector('.rnp-th-month-prev');
                if (prev) _setInlineLeft(prev, metricW + sparkW);
                table.querySelectorAll('.rnp-th-month-stick').forEach(el => _setInlineLeft(el, frozen));
                if (scroll) {
                    const visible = Math.max(160, scroll.clientWidth - frozen);
                    _setCssVar(table, '--rnp-marquee-visible', `${Math.round(visible)}px`);
                    _setCssVar(scroll, '--rnp-marquee-visible', `${Math.round(visible)}px`);
                }
                return;
            }

            const ref = [...table.querySelectorAll('tbody tr')].find(tr =>
                tr.querySelector(':scope > .rnp-col-sticky') &&
                (tr.querySelector(':scope > .rnp-metric-col') || tr.querySelector(':scope > .rnp-spark-col'))
            );
            const lefts = [];
            let acc = metricW + sparkW;
            if (ref) {
                [...ref.children].forEach(cell => {
                    if (!cell.classList.contains('rnp-col-sticky')) return;
                    lefts.push(acc);
                    acc += _frozenWeekW();
                });
            }
            const cal = _buildCalendar();
            const frozen = _leftFrozenPx(cal);
            _setCssVar(table, '--rnp-frozen-left', `${frozen}px`);
            if (scroll) _setCssVar(scroll, '--rnp-frozen-left', `${frozen}px`);

            // Проход по всем строкам нужен, только если есть закреплённые колонки и что-то поменялось
            // (позиции или число строк, например после дорисовки ленивых секций).
            const stickKey = lefts.join(',') + '|' + table.rows.length;
            if (lefts.length && table.__rnpStickKey !== stickKey) {
                table.__rnpStickKey = stickKey;
                table.querySelectorAll('tr').forEach(tr => {
                    let i = 0;
                    for (const cell of tr.children) {
                        if (!cell.classList.contains('rnp-col-sticky')) continue;
                        if (lefts[i] != null) _setInlineLeft(cell, lefts[i]);
                        i++;
                    }
                });
            }

            const prev = table.querySelector('.rnp-th-month-prev');
            if (prev) _setInlineLeft(prev, metricW + sparkW);
            table.querySelectorAll('.rnp-th-month-stick').forEach(el => _setInlineLeft(el, frozen));

            if (scroll) {
                const visible = Math.max(160, scroll.clientWidth - frozen);
                _setCssVar(table, '--rnp-marquee-visible', `${Math.round(visible)}px`);
                _setCssVar(scroll, '--rnp-marquee-visible', `${Math.round(visible)}px`);
            }
        });
    }

    function _articleMoneyRub(kpi) {
        if (!kpi) return 0;
        const salesSum = Number(kpi.sales_sum) || 0;
        if (salesSum > 0) return salesSum;
        const ordersSum = Number(kpi.orders_sum) || 0;
        if (ordersSum > 0) return ordersSum;
        return Number(kpi.to_transfer) || 0;
    }

    function _articleMoneySom(kpi, er) {
        return Math.round(_articleMoneyRub(kpi)); // уже в сомах
    }


    // Слайд-шоу главных фото всех артикулов — такого же размера, как галерея в артикуле. Клик открывает артикул.
    function _buildGeneralTopGallery(active) {
        const cards = active.map(a => {
            const label = _sellerArticle(a).replace(/"/g, '&quot;').replace(/</g, '&lt;');
            return `<div class="rnp-test-card rnp-general-pick" title="${label}" onclick="RNP.pick(${a.nm_id})">
              <div class="rnp-test-photo">${_imgHtml(a, 'rnp-test-img', 'c516x688', '', 1, true)}</div>
            </div>`;
        }).join('');
        if (!cards) return '<div class="rnp-general-thumb-empty">—</div>';
        return `<div class="rnp-head-wide-photos rnp-general-photos"><div class="rnp-head-marquee-pin"><div class="rnp-marquee-wrap">
          <div class="rnp-marquee-track">${cards}</div>
        </div></div></div>`;
    }

    // ─── «Общий»: шапка (прибыль, баланс, состояние кабинета, кружки, списки) ──────────
    // Прибыль, кружки и списки — только по включённым артикулам (видимые на панели групп).
    // Баланс и выплаты — по всему кабинету. «Состояние кабинета» — по всем артикулам кабинета.
    let _ghHealth = null;   // строки rnp_cabinet_health за период
    let _ghLogi = null;     // логистика по причинам (включённые)
    let _ghPayouts = null;  // недели «Итого к оплате»
    let _ghBalance = null;  // последний снимок баланса
    let _ghKey = '';
    let _ghLoading = null;

    const GH_COLORS = ['var(--mono-1)', 'var(--mono-2)', '#10B981', 'var(--mono-3)', '#EF4444', 'var(--mono-4)'];
    const GH_MONO = ['var(--mono-1)', 'var(--mono-2)', 'var(--mono-3)', 'var(--mono-4)', 'var(--mono-2)', 'var(--mono-3)'];
    const _ghEsc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const _ghNum = (v) => Math.round(Number(v) || 0).toLocaleString('ru');
    const _ghPct = (v, d = 1) => (Number(v) || 0).toFixed(d).replace('.', ',') + '%';
    const _ghDate = (iso) => String(iso || '').slice(0, 10).split('-').reverse().slice(0, 2).join('.');

    function _ghPeriod(cal) {
        const today = cal?.todayStr || _wbTodayStr();
        const dates = _calAllDates(cal).filter(d => d <= today);
        return { from: dates[0], to: dates[dates.length - 1], days: dates.length, dates };
    }

    // Шапка и итоги «Общего» запоминаются на устройстве по кабинету: после обновления страницы и при смене кабинета
    // сразу видны последние верные цифры именно этого кабинета, свежие подставляются без перерисовки с нуля.
    const GH_CACHE_KEY = (cab) => 'nr_rnp_gh_v1_' + cab + (_mp() !== 'wb' ? '_' + _mp() : '');
    function _ghCacheSave() {
        if (!_cab) return;
        try { localStorage.setItem(GH_CACHE_KEY(_cab), JSON.stringify({ h: _ghHealth, l: _ghLogi, p: _ghPayouts, b: _ghBalance, t: _cabTotals, at: Date.now() })); } catch (e) { /* нет места: просто без кэша */ }
    }
    function _ghHydrate() {
        if (!_cab || _ghHealth || _ghBalance || _ghPayouts || Object.keys(_cabTotals).length) return;
        try {
            const c = JSON.parse(localStorage.getItem(GH_CACHE_KEY(_cab)) || 'null');
            if (!c) return;
            _ghHealth = c.h || null; _ghLogi = c.l || null; _ghPayouts = c.p || null; _ghBalance = c.b || null;
            if (c.t && typeof c.t === 'object') _cabTotals = c.t;
        } catch (e) { /* битый кэш игнорируем */ }
    }

    async function _loadGeneralHead(cal) {
        if (!_db || !_cab) return;
        const per = _ghPeriod(cal);
        if (!per.from) return;
        const ids = _rnpVisibleArticles().map(a => Number(a.nm_id));
        _ghKey = _generalKey(cal);
        const cab = _cab;
        // Здоровье кабинета, логистика, выплаты и баланс есть только у WB: для Ozon блок остаётся пустым.
        if (_mp() === 'ozon') { _ghHealth = []; _ghLogi = []; _ghPayouts = []; _ghBalance = null; return; }
        const [h, l, p, b] = await Promise.all([
            _db.rpc('rnp_cabinet_health', { p_cabinet: cab, p_from: per.from, p_to: per.to }),
            _db.rpc('rnp_logistics_split', { p_cabinet: cab, p_from: per.from, p_to: per.to, p_nm_ids: ids }),
            _db.rpc('rnp_cabinet_payouts', { p_cabinet: cab, p_weeks: 8 }),
            _db.from('wb_balance_daily').select('date,current,for_withdraw').eq('cabinet_id', cab).order('date', { ascending: false }).limit(1),
        ].map(q => Promise.resolve(q).catch(e => ({ error: e }))));
        if (cab !== _cab) return;
        _ghHealth = h?.error ? null : (h?.data || []);
        _ghLogi = l?.error ? null : (l?.data || []);
        _ghPayouts = p?.error ? null : (p?.data || []);
        _ghBalance = b?.error ? null : ((b?.data || [])[0] || null);
        [h, l, p, b].forEach(r => { if (r?.error) console.warn('[RNP] шапка «Общего»:', r.error.message || r.error); });
        _ghCacheSave();
    }

    // Набор включённых изменился (выключили артикул или группу) — пересчитать итоги и шапку.
    function _ensureGeneralFresh(cal) {
        if (!_cab) return;
        _ghHydrate();
        if (_ghLoading || !_db) return;
        const key = _generalKey(cal);
        if (key === _ghKey && key === _cabTotalsKey) return;
        _ghLoading = (async () => {
            await _loadCabinetTotals(cal);
            await _loadGeneralHead(cal);
            _cabinetColsCacheKey = '';
            _cabinetColsCacheVal = null;
        })().finally(() => {
            _ghLoading = null;
            if (_activeNm === GENERAL_TAB) _renderActiveTable();
            try { document.dispatchEvent(new Event('nr-rnp-summary-ready')); } catch (e) { /* сводка обновится при следующем открытии */ }
        });
    }

    function _ghRing(segs, center, sub, size) {
        const total = segs.reduce((x, s) => x + Math.max(0, s.v), 0);
        let acc = 0;
        const paths = total > 0 ? segs.filter(s => s.v > 0).map(s => {
            const a0 = acc / total * 100;
            acc += s.v;
            const d = _donutSlicePath(a0, acc / total * 100, 46, 31, 50, 50);
            const click = s.click ? ` onclick="${s.click}" style="cursor:pointer"` : '';
            return d ? `<path d="${d}" fill="${s.c}"${click}><title>${_ghEsc(s.name)}</title></path>` : '';
        }).join('') : '<circle cx="50" cy="50" r="38.5" fill="none" stroke="var(--border)" stroke-width="15"></circle>';
        return `<div class="rnp-gh-ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 100 100">${paths}</svg>
          <div class="rnp-gh-ring-c"><b>${center}</b><span>${sub}</span></div></div>`;
    }

    function _ghLegend(items) {
        return `<div class="rnp-gh-leg">${items.map(it => `<div class="rnp-gh-leg-row"${it.click ? ` onclick="${it.click}"` : ''}>
            <i style="background:${it.c}"></i><span title="${_ghEsc(it.full || it.name)}">${_ghEsc(it.name)}</span><b>${it.val}</b></div>`).join('')}</div>`;
    }

    function _ghInfoIcon(key, light) {
        return `<span class="rnp-gh-i${light ? ' is-light' : ''}" onclick="event.stopPropagation();RNP.ghInfo(this,'${key}')">i</span>`;
    }

    const GH_INFO = {
        profit: 'Прибыль по включённым артикулам за период: к перечислению − логистика − хранение − штрафы − обработка − реклама − себестоимость. Маржа — прибыль ÷ к перечислению. ДРР — реклама ÷ сумма заказов.',
        balance: 'Баланс — сколько на счёте WB на конец последнего сохранённого дня (снимок раз в сутки). «К выводу в понедельник» — «Итого к оплате» недельного отчёта за закрытую неделю: WB выплачивает её в понедельник через неделю. Вторая строка — текущая неделя, она ещё набегает.',
        health: 'Оценка 0–100 по всем артикулам кабинета, включая скрытые. Деньги (30%): маржа и доля выручки с прибыльных. Карточки (15%): конверсия в корзину и CTR рекламы. Реклама (15%): ДРР и доля рекламы на убыточных. Выкуп и логистика (20%): выкуп и логистика к выручке. Запасы (20%): товар, который скоро закончится, и залежи больше чем на 90 дней. 70+ — хорошо, 40–69 — средне, ниже — плохо.',
        revenue: 'Реализация включённых артикулов и куда она ушла: комиссия и эквайринг WB, логистика, реклама, хранение и штрафы. «Остаётся» — до вычета себестоимости.',
        logistics: 'Логистика из финотчёта WB по причинам. «К клиенту при отмене» — доставка заказов, от которых покупатель отказался.',
        buyout: 'Заказы, которые покупатель выкупил, отказы и возвраты за период.',
        cats: 'Остаток на складах WB и своих складах по категориям включённых артикулов.',
        stock: 'Остаток на складе WB (FBO) и на своих складах (FBS).',
        runway: '«Хватит на» — остаток ÷ средние продажи в день за период. «Хранение в день» — расход на хранение из финотчёта ÷ число дней периода.',
        top: 'Самая высокая маржа среди включённых артикулов с продажами за период.',
        loss: 'Включённые артикулы, у которых за период прибыль ниже нуля, и артикулы без продаж, но с расходами на хранение, рекламу или штрафы.',
    };

    function _ghInfo(el, key) {
        document.querySelectorAll('.rnp-gh-pop').forEach(x => x.remove());
        const txt = GH_INFO[key];
        if (!txt || !el) return;
        const pop = document.createElement('div');
        pop.className = 'rnp-gh-pop';
        pop.textContent = txt;
        document.body.appendChild(pop);
        const r = el.getBoundingClientRect();
        const w = Math.min(320, window.innerWidth - 24);
        pop.style.width = w + 'px';
        pop.style.left = Math.max(12, Math.min(r.left - 10, window.innerWidth - w - 12)) + 'px';
        pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
        setTimeout(() => {
            const close = (e) => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', close, true); } };
            document.addEventListener('click', close, true);
        }, 0);
    }

    // Единая модалка сайта: размытый прозрачный фон, одна ширина, заголовок + крестик.
    function _rnpModal(title, sub, bodyHtml) {
        document.getElementById('rnp-modal')?.remove();
        const ov = document.createElement('div');
        ov.id = 'rnp-modal';
        ov.className = 'rnp-plan-overlay';
        ov.innerHTML = `<div class="rnp-plan-panel rnp-modal-panel" role="dialog" aria-modal="true">
          <div class="rnp-plan-head"><div class="rnp-modal-titles"><div class="rnp-plan-title">${_ghEsc(title)}</div>${sub ? `<div class="rnp-modal-sub">${_ghEsc(sub)}</div>` : ''}</div>
          <button type="button" class="rnp-plan-close" aria-label="Закрыть">×</button></div>
          <div class="rnp-modal-body">${bodyHtml}</div></div>`;
        const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('.rnp-plan-close')) close(); });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(ov);
        return ov.querySelector('.rnp-modal-body');
    }

    function _ghKpis(items) {
        return `<div class="rnp-modal-kpis">${items.map(([l, v, cls]) => `<div><span>${l}</span><b class="${cls || ''}">${v}</b></div>`).join('')}</div>`;
    }

    function _ghTable(cols, rows, onRow) {
        const th = cols.map((c, i) => `<th${i ? ' class="num"' : ''}>${c}</th>`).join('');
        const tr = rows.map(r => `<tr${onRow && r.nm ? ` onclick="document.getElementById('rnp-modal')?.remove();RNP.pick(${r.nm})"` : ''}>${r.cells.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('');
        return `<div class="rnp-modal-table-wrap"><table class="rnp-modal-table"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
    }

    // Показатели каждого включённого артикула за период — тем же расчётом, что и строки РНП.
    function _ghArticleStats(active, cal) {
        return active.map(a => {
            const k = _periodSummary(a, _dataCache[a.nm_id] || {}, cal) || {};
            const st = _schemeWhTotals(_stockCache[a.nm_id] || {});
            return {
                a, nm: a.nm_id, name: _sellerArticle(a), cat: _articleCategory(a),
                orders: Number(k.orders_count) || 0, ordersSum: Number(k.orders_sum) || 0,
                sales: Number(k.sales_count) || 0, cancels: Number(k.cancels_count) || 0, returns: Number(k.returns_count) || 0,
                realization: Number(k.realization) || 0, transfer: Number(k.to_transfer) || 0,
                delivery: Number(k.delivery_sum) || 0, storage: Number(k.storage_sum) || 0, penalty: Number(k.penalty_sum) || 0,
                ads: Number(k.ad_spend) || 0, profit: Number(k.profit) || 0, margin: Number(k.margin_pct) || 0,
                fbo: st.fbo, fbs: st.fbs, stock: st.total,
            };
        });
    }

    // «Состояние кабинета»: 5 направлений по всем артикулам кабинета + список действий.
    function _ghHealthModel(rows, days) {
        if (!Array.isArray(rows) || !rows.length) return null;
        const R = rows.map(x => {
            const o = {};
            Object.keys(x).forEach(k => { o[k] = typeof x[k] === 'string' && k !== 'art' && k !== 'category' ? Number(x[k]) : x[k]; });
            ['orders', 'orders_sum', 'sales', 'returns', 'cancels', 'to_transfer', 'realization', 'delivery', 'storage', 'penalty', 'clicks', 'baskets', 'ad_spend', 'ad_views', 'ad_clicks', 'stock', 'cost']
                .forEach(k => { o[k] = Number(o[k]) || 0; });
            o.profit = o.to_transfer - o.delivery - o.storage - o.penalty - o.ad_spend - Math.max(0, o.sales - o.returns) * o.cost;
            o.rate = days > 0 ? o.orders / days : 0;
            o.cover = o.rate > 0 ? o.stock / o.rate : (o.stock > 0 ? 9999 : 0);
            const fin = o.sales + o.cancels + o.returns;
            o.buy = fin > 0 ? o.sales / fin * 100 : null;
            o.ctr = o.ad_views > 0 ? o.ad_clicks / o.ad_views * 100 : null;
            o.c2b = o.clicks > 0 ? o.baskets / o.clicks * 100 : null;
            o.name = o.art || ('WB ' + o.nm_id);
            return o;
        });
        const S = (k, f) => R.filter(f || (() => true)).reduce((x, o) => x + o[k], 0);
        const tr = S('to_transfer'), profit = S('profit'), ads = S('ad_spend'), os = S('orders_sum');
        const deliv = S('delivery'), sales = S('sales'), can = S('cancels'), ret = S('returns');
        const realiz = S('realization') || S('to_transfer') || 1;
        const cl = (v, bad, good) => Math.max(0, Math.min(100, (v - bad) / (good - bad) * 100));
        const margin = tr > 0 ? profit / tr * 100 : 0;
        const profShare = tr > 0 ? S('to_transfer', o => o.profit > 0) / tr * 100 : 0;
        const clk = S('clicks'), bsk = S('baskets'), c2b = clk > 0 ? bsk / clk * 100 : 0;
        const vw = S('ad_views'), acl = S('ad_clicks'), ctr = vw > 0 ? acl / vw * 100 : 0;
        const drr = os > 0 ? ads / os * 100 : 0;
        const adsLoss = ads > 0 ? S('ad_spend', o => o.profit < 0) / ads * 100 : 0;
        const buy = (sales + can + ret) > 0 ? sales / (sales + can + ret) * 100 : 0;
        const logP = realiz > 0 ? deliv / realiz * 100 : 0;
        const ordTot = S('orders') || 1, stockTot = S('stock') || 1;
        const lost = S('orders', o => o.rate >= 1 && o.cover < 7) / ordTot * 100;
        const over = S('stock', o => o.cover > 90) / stockTot * 100;
        const pillars = [
            { key: 'money', name: 'Деньги', w: 30, s: (cl(margin, 0, 20) + cl(profShare, 50, 95)) / 2, d: `маржа ${_ghPct(margin)}; ${Math.round(profShare)}% выручки — с прибыльных` },
            { key: 'cards', name: 'Карточки', w: 15, s: (cl(c2b, 3, 10) + cl(ctr, 1, 4)) / 2, d: `в корзину ${_ghPct(c2b)}; CTR рекламы ${_ghPct(ctr)}` },
            { key: 'ads', name: 'Реклама', w: 15, s: (cl(drr, 20, 5) + cl(adsLoss, 50, 0)) / 2, d: `ДРР ${_ghPct(drr)}; ${Math.round(adsLoss)}% рекламы — на убыточные` },
            { key: 'buy', name: 'Выкуп и логистика', w: 20, s: (cl(buy, 15, 50) + cl(logP, 35, 15)) / 2, d: `выкуп ${Math.round(buy)}%; логистика ${Math.round(logP)}% выручки` },
            { key: 'stock', name: 'Запасы', w: 20, s: (cl(lost, 30, 0) + cl(over, 60, 10)) / 2, d: `${Math.round(over)}% остатков — запас больше 90 дней` },
        ];
        pillars.forEach(p => { p.s = Math.round(p.s); });
        const score = Math.round(pillars.reduce((x, p) => x + p.s * p.w, 0) / 100);
        const month = days > 0 ? 30 / days : 0;
        const by = (arr, f) => arr.slice().sort(f);
        const acts = [];
        const slow = R.filter(o => o.stock >= 30 && o.cover > 90 && o.rate < 1);
        if (slow.length) acts.push({ pil: 'Запасы', title: 'Залежи и несезон: распродать', money: '',
            why: `${slow.length} арт. продаются меньше 1 шт в день, на складе ${_ghNum(S('stock', o => slow.includes(o)))} шт · ${_ghNum(slow.reduce((x, o) => x + o.stock * o.cost, 0))} сом себестоимости`,
            todo: 'Скидка или акция, вывести часть с FBO, не шить до сезона',
            list: by(slow, (a, b) => b.stock * b.cost - a.stock * a.cost).map(o => ({ nm: o.nm_id, n: o.name, d: `${_ghNum(o.stock)} шт · ${o.orders} заказов` })) });
        const over90 = R.filter(o => o.stock >= 30 && o.cover > 90 && o.rate >= 1);
        if (over90.length) acts.push({ pil: 'Запасы', title: 'Избыток у ходовых: не шить, пока не уйдёт', money: 'деньги заморожены',
            why: `${over90.length} арт. с запасом больше чем на 90 дней · ${_ghNum(over90.reduce((x, o) => x + o.stock * o.cost, 0))} сом себестоимости`,
            todo: 'Остановить пошив этих цветов, дать акцию, перекинуть рекламу',
            list: by(over90, (a, b) => b.stock * b.cost - a.stock * a.cost).map(o => ({ nm: o.nm_id, n: o.name, d: `${_ghNum(o.stock)} шт · хватит ≈ ${Math.round(o.cover)} дн.` })) });
        const adLoss = R.filter(o => o.ad_spend > 0 && o.profit < 0);
        if (adLoss.length) acts.push({ pil: 'Реклама', title: 'Реклама на убыточных товарах', money: `≈ ${_ghNum(adLoss.reduce((x, o) => x + o.ad_spend, 0) * month)} /мес`,
            why: `${adLoss.length} арт. в минусе, реклама на них ${_ghNum(adLoss.reduce((x, o) => x + o.ad_spend, 0))} сом за период`,
            todo: 'Снизить ставки или выключить кампании, пока товар в минусе',
            list: by(adLoss, (a, b) => b.ad_spend - a.ad_spend).map(o => ({ nm: o.nm_id, n: o.name, d: `реклама ${_ghNum(o.ad_spend)} · итог ${_ghNum(o.profit)}` })) });
        const cancels = R.filter(o => o.cancels >= Math.max(5, days * 2) && o.buy != null && o.buy < 20);
        if (cancels.length) acts.push({ pil: 'Выкуп и логистика', title: 'Отмены съедают логистику', money: `≈ ${_ghNum(cancels.reduce((x, o) => x + o.delivery, 0) * month)} /мес`,
            why: `${cancels.length} арт. с выкупом ниже 20%, логистика по ним ${_ghNum(cancels.reduce((x, o) => x + o.delivery, 0))} сом`,
            todo: 'Проверить размерную сетку, цвет на фото, описание и отзывы',
            list: by(cancels, (a, b) => b.delivery - a.delivery).map(o => ({ nm: o.nm_id, n: o.name, d: `выкуп ${Math.round(o.buy)}% · ${o.cancels} отмен` })) });
        const restock = R.filter(o => o.rate >= 1 && o.cover < 10);
        if (restock.length) acts.push({ pil: 'Запасы', title: 'Пополнить ходовые', money: 'риск потерять заказы',
            why: `${restock.length} арт. закончатся быстрее чем за 10 дней`, todo: 'Отгрузить на склад WB или отшить',
            list: by(restock, (a, b) => a.cover - b.cover).map(o => ({ nm: o.nm_id, n: o.name, d: `${_ghNum(o.stock)} шт · хватит ≈ ${Math.max(0, Math.round(o.cover))} дн.` })) });
        const lowC2b = R.filter(o => o.clicks >= Math.max(100, days * 30) && o.c2b != null && o.c2b < c2b * 0.6);
        if (lowC2b.length) acts.push({ pil: 'Карточки', title: 'Слабая конверсия в корзину', money: '',
            why: `${lowC2b.length} арт. ниже ${_ghPct(c2b * 0.6)} (в среднем по кабинету ${_ghPct(c2b)})`, todo: 'Цена, первое фото, отзывы, размерная сетка',
            list: by(lowC2b, (a, b) => b.clicks - a.clicks).map(o => ({ nm: o.nm_id, n: o.name, d: `${_ghPct(o.c2b)} · ${_ghNum(o.clicks)} переходов` })) });
        const ctrs = R.filter(o => o.ctr != null && o.ad_views >= 2000).map(o => o.ctr).sort((a, b) => a - b);
        const medCtr = ctrs.length ? ctrs[Math.floor(ctrs.length / 2)] : 0;
        const lowCtr = R.filter(o => o.ad_views >= 3000 && o.ctr != null && o.ctr < medCtr * 0.7);
        if (lowCtr.length) acts.push({ pil: 'Карточки', title: 'Низкий CTR рекламы', money: '',
            why: `${lowCtr.length} арт. заметно ниже медианы ${_ghPct(medCtr)}`, todo: 'А/Б тест главного фото (раздел А/Б)',
            list: by(lowCtr, (a, b) => b.ad_views - a.ad_views).map(o => ({ nm: o.nm_id, n: o.name, d: `CTR ${_ghPct(o.ctr, 2)} · ${_ghNum(o.ad_views)} показов` })) });
        const zero = R.filter(o => o.sales === 0 && (o.storage + o.ad_spend + o.penalty) > 0);
        if (zero.length) acts.push({ pil: 'Запасы', title: 'Хранение без продаж', money: `≈ ${_ghNum(zero.reduce((x, o) => x + o.storage + o.ad_spend + o.penalty, 0) * month)} /мес`,
            why: `${zero.length} арт. без единой продажи, расходы ${_ghNum(zero.reduce((x, o) => x + o.storage + o.ad_spend + o.penalty, 0))} сом`,
            todo: 'Распродать, вывезти или выключить с хранения',
            list: by(zero, (a, b) => (b.storage + b.ad_spend) - (a.storage + a.ad_spend)).map(o => ({ nm: o.nm_id, n: o.name, d: `${o.orders} заказов, 0 продаж` })) });
        return { score, pillars, acts, total: R.length };
    }

    function _ghLevel(s) { return s >= 70 ? 'хорошо' : (s >= 40 ? 'средне' : 'плохо'); }
    function _ghLevelColor(s) { return s >= 70 ? '#12a150' : (s >= 40 ? '#f59e0b' : '#dc2626'); }

    function _ghSpark(vals, w, h, color) {
        const n = vals.map(v => Number(v) || 0);
        if (n.length < 2 || n.every(v => v === 0)) return '';
        const mx = Math.max(...n), mn = Math.min(...n), rg = (mx - mn) || 1;
        const d = n.map((v, i) => `${i ? 'L' : 'M'}${(i / (n.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 3 - (v - mn) / rg * (h - 6)).toFixed(1)}`).join(' ');
        return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
    }

    function _ghModel(active, cal) {
        const per = _ghPeriod(cal);
        const st = _ghArticleStats(active, cal);
        const sum = (k, f) => st.filter(f || (() => true)).reduce((x, o) => x + o[k], 0);
        const today = cal?.todayStr || _wbTodayStr();
        const daily = per.dates.map(dt => active.reduce((x, a) => {
            const raw = _dataCache[a.nm_id]?.[dt];
            return x + (raw ? (Number(_derive(raw, a)?.profit) || 0) : 0);
        }, 0));
        const payouts = (_ghPayouts || []).map(p => ({ ...p, amount: Number(p.to_withdraw) || 0 }));
        const next = payouts.filter(p => p.closed && String(p.pay_date) > today).sort((a, b) => String(a.pay_date).localeCompare(String(b.pay_date)))[0] || null;
        const open = payouts.find(p => !p.closed) || null;
        return { per, st, sum, daily, next, open, payouts, health: _ghHealthModel(_ghHealth, per.days) };
    }

    /** Карточки сводки (прибыль, куда уходит выручка, логистика, выкупы, остатки, топ-5, слабые товары).
     *  Живут в Аналитике → «Сводка РНП» (владелец, 23 ноября 2026: убрать с РНП и перенести в Аналитику). grp — группа артикулов или null. */
    function _buildSummaryCards(active, cal, grp) {
        const M = _ghModel(active, cal);
        const { st, sum } = M;
        const profit = sum('profit'), transfer = sum('transfer'), ads = sum('ads'), os = sum('ordersSum');
        const margin = transfer > 0 ? profit / transfer * 100 : 0;
        const drr = os > 0 ? ads / os * 100 : 0;
        const nInc = active.length;
        const hero = `<div class="rnp-gh-hero rnp-gh-profit" onclick="RNP.ghOpen('profit')">
            <div><div class="rnp-gh-lbl">Прибыль ${_ghInfoIcon('profit', true)}<span class="rnp-gh-chip">${grp ? grp.replace(/</g, '&lt;') + ' · ' : ''}${nInc} арт.</span></div>
            <div class="rnp-gh-big ${profit < 0 ? 'neg' : ''}">${_ghNum(profit)}</div>
            <div class="rnp-gh-sub">заказы ${_ghNum(sum('orders'))} · продажи ${_ghNum(sum('sales'))} · маржа ${_ghPct(margin)} · ДРР ${_ghPct(drr)}</div></div>
            <div class="rnp-gh-spark">${_ghSpark(M.daily, 96, 40, '#34d399')}</div></div>`;
        // Баланс WB и «К выводу» теперь на дашборде (nr-dash-blocks.js), здесь их нет.
        const H = M.health;
        const health = H ? `<div class="rnp-gh-hero rnp-gh-health" onclick="RNP.ghOpen('health')">
            <div class="rnp-gh-lbl">Состояние кабинета ${_ghInfoIcon('health', true)}<span class="rnp-gh-chip">все ${H.total} арт.</span></div>
            <div class="rnp-gh-score"><div class="rnp-gh-big">${H.score}<small> / 100</small></div><span class="rnp-gh-cta">Что улучшить →</span></div>
            ${H.pillars.map(p => `<div class="rnp-gh-bar"><span>${p.name}</span><div><i style="width:${p.s}%"></i></div><b>${p.s}</b></div>`).join('')}</div>`
            : (_mp() === 'ozon' ? `<div class="rnp-gh-hero rnp-gh-health"><div class="rnp-gh-lbl">Состояние кабинета</div><div class="rnp-gh-sub">Для Ozon пока не считается</div></div>` : `<div class="rnp-gh-hero rnp-gh-health"><div class="rnp-gh-lbl">Состояние кабинета</div><div class="rnp-gh-sub">Считаем…</div></div>`);
        const fbo = sum('fbo'), fbs = sum('fbs'), stockT = fbo + fbs;
        const pc = _schemePercents(fbo, fbs);
        const stockCard = `<div class="rnp-gh-card"><div class="rnp-gh-title">Остатки: FBO и FBS ${_ghInfoIcon('stock')}</div>
            <div class="rnp-gh-flex">${_ghRing([{ name: 'FBO', v: fbo, c: 'var(--mono-1)', click: "RNP.ghOpen('stock','fbo')" }, { name: 'FBS', v: fbs, c: 'var(--mono-3)', click: "RNP.ghOpen('stock','fbs')" }], _ghNum(stockT), 'шт', 92)}
            ${_ghLegend([{ name: 'FBO · склад WB', val: pc.fbo + '%', c: 'var(--mono-1)', click: "RNP.ghOpen('stock','fbo')" }, { name: 'FBS · свой склад', val: pc.fbs + '%', c: 'var(--mono-3)', click: "RNP.ghOpen('stock','fbs')" }])}</div></div>`;
        // В «Σ Общее» по группе баланс/прибыль/здоровье кабинета дублируют вкладку «Общий» — вместо них
        // остатки с «хватит на N дней» и расходом на хранение в день (идея владельца после 5 макетов).
        const avgDailySales = M.per.days > 0 ? sum('sales') / M.per.days : 0;
        const runwayDays = avgDailySales > 0 ? stockT / avgDailySales : null;
        const storagePerDay = M.per.days > 0 ? sum('storage') / M.per.days : 0;
        const runwayPill = runwayDays == null ? ''
            : runwayDays <= 21 ? '<span class="rnp-gh-pill warn">докупать скоро</span>'
            : '';
        const stockRunwayCard = `<div class="rnp-gh-card rnp-gh-runway"><div class="rnp-gh-title">Остатки и хранение ${_ghInfoIcon('runway')}</div>
            <div class="rnp-gh-runway-row">
              <div class="rnp-gh-flex">${_ghRing([{ name: 'FBO', v: fbo, c: 'var(--mono-1)', click: "RNP.ghOpen('stock','fbo')" }, { name: 'FBS', v: fbs, c: 'var(--mono-3)', click: "RNP.ghOpen('stock','fbs')" }], _ghNum(stockT), 'шт', 92)}
              ${_ghLegend([{ name: 'FBO · склад WB', val: pc.fbo + '%', c: 'var(--mono-1)', click: "RNP.ghOpen('stock','fbo')" }, { name: 'FBS · свой склад', val: pc.fbs + '%', c: 'var(--mono-3)', click: "RNP.ghOpen('stock','fbs')" }])}</div>
              <div class="rnp-gh-runway-sep"></div>
              <div class="rnp-gh-runway-stat"><span>Хватит на</span><b>${runwayDays == null ? '—' : '≈ ' + Math.round(runwayDays)} <small>${runwayDays == null ? '' : 'дней'}</small></b>${runwayPill}<em>при ${_ghNum(Math.round(avgDailySales))} шт/день</em></div>
              <div class="rnp-gh-runway-sep"></div>
              <div class="rnp-gh-runway-stat"><span>Хранение в день</span><b class="warn">${_ghNum(Math.round(storagePerDay))} <small>сом</small></b><em>≈ ${_ghNum(Math.round(storagePerDay * 30))} сом/мес</em></div>
            </div></div>`;
        // кружки
        const real = sum('realization');
        const comm = Math.max(0, real - transfer), deliv = sum('delivery'), stp = sum('storage') + sum('penalty');
        const rest = Math.max(0, real - comm - deliv - ads - stp);
        const rev = [['Комиссия WB', comm, GH_COLORS[0]], ['Логистика', deliv, GH_COLORS[1]], ['Реклама', ads, GH_COLORS[3]], ['Хранение', stp, GH_COLORS[4]], ['Остаётся', rest, GH_COLORS[2]]];
        const pct = (v, t) => t > 0 ? Math.round(v / t * 100) + '%' : '—';
        const ringSize = 112;
        const revCard = `<div class="rnp-gh-card" onclick="RNP.ghOpen('revenue')"><div class="rnp-gh-title">Куда уходит выручка ${_ghInfoIcon('revenue')}</div>
            <div class="rnp-gh-flex">${_ghRing(rev.map(([n, v, c]) => ({ name: n, v, c })), real >= 1e6 ? (real / 1e6).toFixed(2).replace('.', ',') + ' млн' : _ghNum(real), 'сом', ringSize)}
            ${_ghLegend(rev.map(([n, v, c]) => ({ name: n, val: pct(v, real), c })))}</div></div>`;
        const LG = { 'К клиенту при отмене': GH_COLORS[4], 'К клиенту при продаже': GH_COLORS[1], 'От клиента при отмене': GH_COLORS[3], 'От клиента при возврате': GH_COLORS[5] };
        const LGN = { 'К клиенту при отмене': 'Доставка отмен', 'К клиенту при продаже': 'Доставка продаж', 'От клиента при отмене': 'Обратно отмены', 'От клиента при возврате': 'Возвраты' };
        const logRows = (_ghLogi || []).map(r => ({ name: r.reason, v: Number(r.amount) || 0 })).filter(r => r.v > 0);
        const logT = logRows.reduce((x, r) => x + r.v, 0);
        const logCard = `<div class="rnp-gh-card" onclick="RNP.ghOpen('logistics')"><div class="rnp-gh-title">На что уходит логистика ${_ghInfoIcon('logistics')}</div>
            <div class="rnp-gh-flex">${_ghRing(logRows.map((r, i) => ({ name: r.name, v: r.v, c: LG[r.name] || GH_MONO[(i + 2) % 6] })), logT >= 1000 ? Math.round(logT / 1000) + ' т' : _ghNum(logT), 'сом', ringSize)}
            ${_ghLegend(logRows.slice(0, 5).map((r, i) => ({ name: LGN[r.name] || r.name, full: r.name, val: pct(r.v, logT), c: LG[r.name] || GH_MONO[(i + 2) % 6] })))}</div></div>`;
        const sales = sum('sales'), can = sum('cancels'), ret = sum('returns'), bt = sales + can + ret;
        const buyCard = `<div class="rnp-gh-card" onclick="RNP.ghOpen('buyout')"><div class="rnp-gh-title">Выкупы и отказы ${_ghInfoIcon('buyout')}</div>
            <div class="rnp-gh-flex">${_ghRing([{ name: 'Выкуплено', v: sales, c: GH_COLORS[2] }, { name: 'Отказы', v: can, c: GH_COLORS[5] }, { name: 'Возвраты', v: ret, c: GH_COLORS[4] }], pct(sales, bt), 'выкуп', ringSize)}
            ${_ghLegend([{ name: 'Выкуплено', val: _ghNum(sales), c: GH_COLORS[2] }, { name: 'Отказы', val: _ghNum(can), c: GH_COLORS[5] }, { name: 'Возвраты', val: _ghNum(ret), c: GH_COLORS[4] }])}</div></div>`;
        const cats = {};
        st.forEach(o => { cats[o.cat] = (cats[o.cat] || 0) + o.stock; });
        let catList = Object.entries(cats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
        if (catList.length > 5) catList = [...catList.slice(0, 4), ['Остальные', catList.slice(4).reduce((x, [, v]) => x + v, 0)]];
        const catT = catList.reduce((x, [, v]) => x + v, 0);
        const catEnc = (n) => n === 'Остальные' ? '' : encodeURIComponent(n).replace(/'/g, '%27');
        const catCard = `<div class="rnp-gh-card"><div class="rnp-gh-title">Остатки по категориям ${_ghInfoIcon('cats')}</div>
            <div class="rnp-gh-flex">${_ghRing(catList.map(([n, v], i) => ({ name: n, v, c: GH_MONO[i % 6], click: `RNP.ghOpen('category','${catEnc(n)}')` })), String(Object.keys(cats).length), 'кат.', ringSize)}
            ${_ghLegend(catList.map(([n, v], i) => ({ name: n, full: `${n}: ${_ghNum(v)} шт`, val: pct(v, catT), c: GH_MONO[i % 6], click: `RNP.ghOpen('category','${catEnc(n)}')` })))}</div></div>`;
        // правая колонка
        const minSales = Math.max(1, M.per.days);
        const top = st.filter(o => o.sales >= minSales && o.transfer > 0).sort((a, b) => b.margin - a.margin).slice(0, 5);
        const topCard = `<div class="rnp-gh-card rnp-gh-list"><div class="rnp-gh-title">Топ-5 маржинальных ${_ghInfoIcon('top')}<small>маржа · прибыль, сом</small></div>
            ${top.length ? top.map((o, i) => `<div class="rnp-gh-li" onclick="RNP.pick(${o.nm})"><em>${i + 1}</em><span title="${_ghEsc(o.name)}">${_ghEsc(o.name)}</span>
              <u><i style="width:${Math.max(4, Math.min(100, o.margin * 2))}%"></i></u><b class="pos">${_ghPct(o.margin)}</b><small>${o.profit >= 0 ? '+' : ''}${_ghNum(o.profit)}</small></div>`).join('')
              : '<div class="rnp-gh-empty">Нет артикулов с продажами за период</div>'}</div>`;
        const losses = st.filter(o => o.profit < 0).sort((a, b) => a.profit - b.profit);
        const zero = st.filter(o => o.sales === 0 && (o.storage + o.ads + o.penalty) > 0).sort((a, b) => (b.storage + b.ads + b.penalty) - (a.storage + a.ads + a.penalty));
        const lossSum = losses.reduce((x, o) => x + o.profit, 0);
        const lossCard = `<div class="rnp-gh-card rnp-gh-loss"><div class="rnp-gh-loss-h">ТЕРЯЕМ НА СЛАБЫХ ТОВАРАХ ${_ghInfoIcon('loss')}</div>
            <div class="rnp-gh-loss-big">${_ghNum(lossSum)} <small>сом</small></div>
            <div class="rnp-gh-sub2">${losses.length} из ${nInc} артикулов в минусе</div>
            <div class="rnp-gh-sec" onclick="RNP.ghOpen('loss')">Хуже всех →</div>
            ${losses.slice(0, 3).map((o, i) => `<div class="rnp-gh-li neg" onclick="RNP.pick(${o.nm})"><em>${i + 1}</em><span title="${_ghEsc(o.name)}">${_ghEsc(o.name)}</span><b>${_ghNum(o.profit)}</b><small>${o.sales} прод.</small></div>`).join('') || '<div class="rnp-gh-empty">Нет</div>'}
            <div class="rnp-gh-sec" onclick="RNP.ghOpen('zero')">Без продаж, но платим →</div>
            ${zero.slice(0, 3).map((o, i) => `<div class="rnp-gh-li neg" onclick="RNP.pick(${o.nm})"><em>${i + 1}</em><span title="${_ghEsc(o.name)}">${_ghEsc(o.name)}</span><b>−${_ghNum(o.storage + o.ads + o.penalty)}</b></div>`).join('') || '<div class="rnp-gh-empty">Нет</div>'}
            </div>`;
        // У конкретной группы (Σ Общее) из всего «Общий» оставляем только остатки — компактно, на всю ширину.
        const groupBody = `<div class="rnp-gh-group-stock">${stockRunwayCard}</div>`;
        const generalBody = `<div class="rnp-gh-grid">
            <div class="rnp-gh-col">${hero}${health}${stockCard}</div>
            <div class="rnp-gh-rings">${revCard}${logCard}${buyCard}${catCard}</div>
            <div class="rnp-gh-col">${topCard}${lossCard}</div>
          </div>`;
        return grp ? groupBody : generalBody;
    }

    /** Верх «Общего» и «Σ Общее» группы: полоса вместо ленты фото. Литраж и цена до ПВЗ каждого артикула, справа остаток группы и средняя цена. */
    function _lastPriceDisc(nm) {
        const raw = _dataCache[nm] || {};
        const days = Object.keys(raw).sort();
        for (let i = days.length - 1; i >= 0; i--) {
            const v = Number((raw[days[i]] || {}).price_disc) || 0;
            if (v > 0) return v;
        }
        return 0;
    }

    function _groupStripNms(active) {
        return (active || []).map(a => Number(a.nm_id));
    }

    function _buildGeneralTopBar(active, cal) {
        _ensureGeneralFresh(cal);
        _tariffInit();
        const M = window.NrRnpMetrics;
        let totStock = 0, totL = 0, sumP = 0, nP = 0;
        const items = (active || []).map(a => {
            const st = _stockTotals(_stockCache[a.nm_id] || {}).wh;
            const lit = M ? M.forArticle(a, st, _tariff).litres : null;
            const price = _lastPriceDisc(a.nm_id);
            totStock += st;
            if (lit != null) totL += lit * st;
            if (price > 0) { sumP += price; nP++; }
            const label = _sellerArticle(a).replace(/</g, '&lt;').replace(/"/g, '&quot;');
            return `<button type="button" class="rnp-gs-art" title="${label}" onclick="RNP.pick(${a.nm_id})">
              <span class="rnp-gs-ph">${_imgHtml(a, 'rnp-test-img', 'c246x328', '', 1, true)}</span>
              <span class="rnp-gs-tx"><b>${lit != null ? (M.fmt(lit) + ' л') : '—'} — ${price > 0 ? _money(price) : '—'}</b><small>${label.slice(0, 22)} · ${_money(st)} шт</small></span>
            </button>`;
        }).join('');
        if (!items) return '<div class="rnp-general-topbar rnp-gh"><div class="rnp-general-thumb-empty">—</div></div>';
        const avg = nP ? sumP / nP : 0;
        const nms = JSON.stringify(_groupStripNms(active));
        const title = _activeGroup ? _groupTitle('Группа') : 'Все артикулы';
        return `<div class="rnp-general-topbar rnp-gh"><div class="rnp-gs" data-nms='${nms}' data-title="${String(title).replace(/"/g, '&quot;')}">
          <div class="rnp-gs-list">${items}</div>
          <div class="rnp-gs-sum"><i>Остаток группы</i><b>${_money(totStock)}<small>шт · ${_money(totL)} л</small></b><i>Средняя до ПВЗ</i><strong>${avg ? _money(avg) + ' сом' : '—'}</strong></div>
        </div></div>`;
    }

    /** ▲▼ у «Заметок» в «Общем»: цена сразу всей группы (то же окно, что у одного артикула). */
    function openGroupPrice(dir) {
        const el = document.querySelector('.rnp-gs');
        if (!el) return;
        let nms = [];
        try { nms = JSON.parse(el.dataset.nms || '[]'); } catch (_) { nms = []; }
        if (!nms.length) return;
        openPrice(nms[0], dir, nms, el.dataset.title || '');
    }

    /** Сводка для Аналитики: рисует карточки в host по данным РНП (по всему кабинету, без группы). */
    function renderSummary(host) {
        if (!host || !_cab || !_db) return false;
        const active = _rnpVisibleArticles();
        if (!active.length) { host.innerHTML = '<div class="an-note">Нет артикулов с данными за период. Откройте РНП и дождитесь загрузки.</div>'; return true; }
        const cal = _buildCalendar();
        _ensureGeneralFresh(cal);
        host.innerHTML = `<div class="rnp-general-topbar rnp-gh rnp-gh--page">${_buildSummaryCards(active, cal, null)}</div>`;
        return true;
    }

    function ghInfo(el, key) { _ghInfo(el, key); }

    function ghOpen(kind, arg) {
        const active = _rnpVisibleArticles();
        const cal = _buildCalendar();
        const M = _ghModel(active, cal);
        const per = `${_ghDate(M.per.from)} – ${_ghDate(M.per.to)}`;
        const inc = `${per} · включённые ${active.length} арт.`;
        const st = M.st;
        const row = (o, cells) => ({ nm: o.nm, cells: [_ghEsc(o.name), ...cells] });
        if (kind === 'profit') {
            const cats = {};
            st.forEach(o => {
                const c = cats[o.cat] || (cats[o.cat] = { orders: 0, sales: 0, transfer: 0, profit: 0 });
                c.orders += o.orders; c.sales += o.sales; c.transfer += o.transfer; c.profit += o.profit;
            });
            const rows = Object.entries(cats).sort((a, b) => b[1].profit - a[1].profit).map(([n, c]) => ({ cells: [_ghEsc(n), _ghNum(c.orders), _ghNum(c.sales), _ghNum(c.transfer), `<span class="${c.profit < 0 ? 'neg' : 'pos'}">${_ghNum(c.profit)}</span>`, c.transfer > 0 ? _ghPct(c.profit / c.transfer * 100) : '—'] }));
            const profit = M.sum('profit'), tr = M.sum('transfer');
            _rnpModal('Прибыль', inc, _ghKpis([['Прибыль', _ghNum(profit), profit < 0 ? 'neg' : 'pos'], ['К перечислению', _ghNum(tr)], ['Маржа', tr > 0 ? _ghPct(profit / tr * 100) : '—'], ['Реклама', _ghNum(M.sum('ads'))]])
                + _ghTable(['Категория', 'Заказы', 'Продажи', 'К перечислению', 'Прибыль', 'Маржа'], rows));
            return;
        }
        if (kind === 'balance') {
            const today = cal?.todayStr || _wbTodayStr();
            const rows = M.payouts.map(p => ({ cells: [`${_ghDate(p.week_start)} – ${_ghDate(p.week_end)}`, `<b>${_ghNum(p.amount)}</b>`, _ghDate(p.pay_date),
                !p.closed ? '<span class="muted">набегает</span>' : (String(p.pay_date) > today ? '<span class="blue">ожидается</span>' : '<span class="pos">выплачено</span>')] }));
            const closed = M.payouts.filter(p => p.closed).slice(0, 4);
            const avg = closed.length ? closed.reduce((x, p) => x + p.amount, 0) / closed.length : 0;
            _rnpModal('Баланс и выплаты', 'Весь кабинет · выплата в понедельник за неделю, закрытую неделей раньше',
                _ghKpis([['Баланс WB', _ghBalance ? _ghNum(_ghBalance.current) : '—'], [M.next ? `К выводу ${_ghDate(M.next.pay_date)}` : 'К выводу', M.next ? _ghNum(M.next.amount) : '—', 'blue'], [M.open ? `Набегает к ${_ghDate(M.open.pay_date)}` : 'Текущая неделя', M.open ? _ghNum(M.open.amount) : '—'], ['Среднее за 4 недели', _ghNum(avg)]])
                + _ghTable(['Неделя отчёта', 'Итого к оплате', 'Дата выплаты', 'Статус'], rows)
                + '<div class="rnp-modal-note">«Итого к оплате» считается по дням из финотчёта WB. Статус ставится по дате выплаты: WB не отдаёт его через API.</div>');
            return;
        }
        if (kind === 'health') {
            const H = M.health;
            if (!H) return;
            const pills = H.pillars.map(p => `<div class="rnp-hl-p"><div><span>${p.name}</span><b style="color:${_ghLevelColor(p.s)}">${p.s}</b></div><u><i style="width:${p.s}%;background:${_ghLevelColor(p.s)}"></i></u><small>${_ghEsc(p.d)}</small></div>`).join('');
            const acts = H.acts.map((a, i) => `<div class="rnp-hl-a"><em>${i + 1}</em><div class="rnp-hl-a-main">
                <div class="rnp-hl-a-t">${_ghEsc(a.title)} <span>${_ghEsc(a.pil)}</span>${a.money ? `<b>${_ghEsc(a.money)}</b>` : ''}</div>
                <div class="rnp-hl-a-w">${_ghEsc(a.why)}</div>
                <div class="rnp-hl-chips">${a.list.slice(0, 3).map(x => `<div onclick="document.getElementById('rnp-modal')?.remove();RNP.pick(${x.nm})"><b title="${_ghEsc(x.n)}">${_ghEsc(x.n)}</b><span>${_ghEsc(x.d)}</span></div>`).join('')}</div>
                <div class="rnp-hl-a-todo"><b>Что сделать:</b> ${_ghEsc(a.todo)}${a.list.length > 3 ? ` <a onclick="this.closest('.rnp-hl-a').classList.toggle('is-open')">Весь список (${a.list.length}) →</a>` : ''}</div>
                <div class="rnp-hl-all">${a.list.map(x => `<div onclick="document.getElementById('rnp-modal')?.remove();RNP.pick(${x.nm})"><b>${_ghEsc(x.n)}</b><span>${_ghEsc(x.d)}</span></div>`).join('')}</div>
              </div></div>`).join('');
            _rnpModal(`Состояние кабинета: ${H.score} / 100 · ${_ghLevel(H.score)}`, `Все ${H.total} артикулов за ${per} · действия отсортированы по тому, сколько денег вернут`,
                `<div class="rnp-hl-pills">${pills}</div><div class="rnp-hl-acts">${acts || '<div class="rnp-gh-empty">Серьёзных проблем не нашли</div>'}</div>`);
            return;
        }
        if (kind === 'revenue') {
            const rows = st.filter(o => o.realization > 0).sort((a, b) => b.realization - a.realization).slice(0, 30)
                .map(o => row(o, [_ghNum(o.realization), _ghNum(o.realization - o.transfer), _ghNum(o.delivery), _ghNum(o.ads), _ghNum(o.storage + o.penalty), `<span class="${o.profit < 0 ? 'neg' : 'pos'}">${_ghNum(o.profit)}</span>`]));
            _rnpModal('Куда уходит выручка', inc, _ghKpis([['Реализация', _ghNum(M.sum('realization'))], ['Комиссия и эквайринг', _ghNum(M.sum('realization') - M.sum('transfer'))], ['Логистика', _ghNum(M.sum('delivery'))], ['Реклама', _ghNum(M.sum('ads'))]])
                + _ghTable(['Артикул', 'Реализация', 'Комиссия WB', 'Логистика', 'Реклама', 'Хранение, штрафы', 'Прибыль'], rows, true));
            return;
        }
        if (kind === 'logistics') {
            const rows = st.filter(o => o.delivery > 0).sort((a, b) => b.delivery - a.delivery).slice(0, 30)
                .map(o => { const t = o.sales + o.cancels + o.returns; const b = t ? o.sales / t * 100 : 0; return row(o, [_ghNum(o.delivery), _ghNum(o.cancels), _ghNum(o.sales), `<span class="${b < 20 ? 'neg' : ''}">${Math.round(b)}%</span>`]); });
            const logT = (_ghLogi || []).reduce((x, r) => x + (Number(r.amount) || 0), 0);
            const canc = (_ghLogi || []).filter(r => r.reason === 'К клиенту при отмене').reduce((x, r) => x + (Number(r.amount) || 0), 0);
            _rnpModal('На что уходит логистика', inc, _ghKpis([['Логистика', _ghNum(logT)], ['К клиенту при отмене', logT ? Math.round(canc / logT * 100) + '%' : '—', 'neg'], ['Отмен', _ghNum(M.sum('cancels'))], ['Продаж', _ghNum(M.sum('sales'))]])
                + _ghTable(['Артикул', 'Логистика, сом', 'Отмен', 'Продаж', 'Выкуп'], rows, true));
            return;
        }
        if (kind === 'buyout') {
            const rows = st.filter(o => o.sales + o.cancels + o.returns >= Math.max(3, M.per.days)).map(o => ({ o, b: o.sales / (o.sales + o.cancels + o.returns) * 100 }))
                .sort((a, b) => a.b - b.b).slice(0, 30).map(({ o, b }) => row(o, [_ghNum(o.orders), _ghNum(o.sales), _ghNum(o.cancels), _ghNum(o.returns), `<span class="${b < 20 ? 'neg' : ''}">${Math.round(b)}%</span>`]));
            const s = M.sum('sales'), c = M.sum('cancels'), r = M.sum('returns');
            _rnpModal('Выкупы и отказы', inc + ' · худший выкуп сверху', _ghKpis([['Заказы', _ghNum(M.sum('orders'))], ['Выкуплено', _ghNum(s), 'pos'], ['Отказы', _ghNum(c)], ['Выкуп', (s + c + r) ? Math.round(s / (s + c + r) * 100) + '%' : '—']])
                + _ghTable(['Артикул', 'Заказов', 'Продаж', 'Отказов', 'Возвратов', 'Выкуп'], rows, true));
            return;
        }
        if (kind === 'stock' || kind === 'category') {
            const cat = kind === 'category' ? decodeURIComponent(arg || '') : '';
            const list = st.filter(o => (kind === 'category' ? (!cat || o.cat === cat) : true) && o.stock > 0)
                .sort((a, b) => (kind === 'stock' ? (b[arg] || 0) - (a[arg] || 0) : b.stock - a.stock));
            const rows = list.slice(0, 40).map(o => row(o, [_ghNum(o.fbo), _ghNum(o.fbs), `<b>${_ghNum(o.stock)}</b>`, _ghNum(o.orders)]));
            const title = kind === 'category' ? (cat ? `Остатки: ${cat}` : 'Остатки: остальные категории') : (arg === 'fbs' ? 'Остатки на своих складах (FBS)' : 'Остатки на складе WB (FBO)');
            _rnpModal(title, inc, _ghKpis([['FBO', _ghNum(list.reduce((x, o) => x + o.fbo, 0))], ['FBS', _ghNum(list.reduce((x, o) => x + o.fbs, 0))], ['Всего', _ghNum(list.reduce((x, o) => x + o.stock, 0))], ['Артикулов', _ghNum(list.length)]])
                + _ghTable(['Артикул', 'FBO', 'FBS', 'Всего', 'Заказов за период'], rows, true));
            return;
        }
        if (kind === 'loss') {
            const list = st.filter(o => o.profit < 0).sort((a, b) => a.profit - b.profit);
            _rnpModal('Артикулы в минусе', inc, _ghKpis([['Итого', _ghNum(list.reduce((x, o) => x + o.profit, 0)), 'neg'], ['Артикулов', _ghNum(list.length)], ['Реклама на них', _ghNum(list.reduce((x, o) => x + o.ads, 0))], ['Хранение на них', _ghNum(list.reduce((x, o) => x + o.storage, 0))]])
                + _ghTable(['Артикул', 'Продаж', 'К перечислению', 'Логистика', 'Реклама', 'Прибыль'], list.map(o => row(o, [_ghNum(o.sales), _ghNum(o.transfer), _ghNum(o.delivery), _ghNum(o.ads), `<span class="neg">${_ghNum(o.profit)}</span>`])), true));
            return;
        }
        if (kind === 'zero') {
            const list = st.filter(o => o.sales === 0 && (o.storage + o.ads + o.penalty) > 0).sort((a, b) => (b.storage + b.ads + b.penalty) - (a.storage + a.ads + a.penalty));
            _rnpModal('Без продаж, но платим', inc, _ghKpis([['Расходы', _ghNum(list.reduce((x, o) => x + o.storage + o.ads + o.penalty, 0)), 'neg'], ['Артикулов', _ghNum(list.length)], ['Хранение', _ghNum(list.reduce((x, o) => x + o.storage, 0))], ['Реклама', _ghNum(list.reduce((x, o) => x + o.ads, 0))]])
                + _ghTable(['Артикул', 'Заказов', 'Хранение', 'Реклама', 'Штрафы', 'Остаток, шт'], list.map(o => row(o, [_ghNum(o.orders), _ghNum(o.storage), _ghNum(o.ads), _ghNum(o.penalty), _ghNum(o.stock)])), true));
        }
    }

    // ─── «Общее по артикулам»: показатели слева, артикулы колонками (по карточкам WB), справа ИТОГ ───────────────
    const BYART_ART = { nm_id: -2, name: 'Артикулы', manual_data: {}, cost_price: 0, logistics_unit: 0, other_costs_unit: 0 };

    // Период берётся из шапки РНП («1 окт – 31 окт»): все дни периода до сегодня.
    function _byArtDates(cal) {
        const days = cal.mode === 'month' ? _calAllDates(cal) : cal.days.map(d => d.date);
        return days.filter(d => d <= cal.todayStr);
    }

    function _byArtSections() {
        return _sectionsForView().map(sec => ({
            ...sec,
            rows: sec.rows.filter(m => !m.isPlan && !m.competitor && !m.cl && m.src !== 'manual' && !m.cabinetOnly),
        })).filter(sec => sec.rows.length);
    }

    function _byArtCols(active, dates) {
        const ordered = [];
        _groupByCategory(active).forEach(([cat, list]) => list.forEach(a => ordered.push({ a, cat })));
        const priceKeys = ['price_base', 'price_disc', 'price_spp', 'disc_pct'];
        const priceAvg = (nm, k) => {
            const map = _priceDaily[nm] || {};
            const vs = dates.map(d => Number(map[d]?.[k])).filter(v => v > 0);
            if (vs.length) return vs.reduce((x, y) => x + y, 0) / vs.length;
            // В период заказов не было — берём последнюю известную цену до его конца.
            const prior = Object.keys(map).filter(d => d <= dates[dates.length - 1] && Number(map[d][k]) > 0).sort().pop();
            return prior ? Number(map[prior][k]) : 0;
        };
        const to = dates[dates.length - 1];
        const cols = ordered.map(({ a, cat }) => {
            const d = _derive(_aggWeek(_dataCache[a.nm_id] || {}, dates), a) || {};
            priceKeys.forEach(k => { d[k] = priceAvg(a.nm_id, k); });
            return { type: 'day', date: to, colKey: 'a' + a.nm_id, dates, byArt: true, data: d, art: a, cat };
        });
        const total = _mergeDerivedMetrics(cols.map(c => c.data)) || {};
        priceKeys.forEach(k => {
            const vs = cols.map(c => Number(c.data[k])).filter(v => v > 0);
            total[k] = vs.length ? vs.reduce((x, y) => x + y, 0) / vs.length : 0;
        });
        cols.push({ type: 'day', date: to, colKey: 'byart-total', dates, byArt: true, isTotalCol: true, data: total });
        return cols;
    }

    function _buildByArtTableHTML(active, cal) {
        _metricRowSeq = 0;
        const dates = _byArtDates(cal);
        if (!dates.length) return '<div class="p-10 text-center" style="color:var(--text-muted)">Нет данных за выбранный период.</div>';
        const cols = _byArtCols(active, dates);
        const arts = cols.filter(c => !c.isTotalCol);
        const artTh = arts.map((c, i) => {
            const a = c.art;
            const label = _ghEsc(_sellerArticle(a));
            const gStart = i > 0 && arts[i - 1].cat !== c.cat ? ' rnp-byart-gstart' : '';
            return `<th class="rnp-th-date rnp-day-col rnp-byart-th${gStart}" onclick="RNP.pick(${a.nm_id})" title="${label}">
              ${_imgHtml(a, 'rnp-byart-img', 'c246x328')}<span class="rnp-byart-name">${label}</span></th>`;
        }).join('');
        const sections = _renderSectionsLazy(_byArtSections(), cols, BYART_ART, -1);
        return `<table class="${_sheetTableClass(' rnp-sheet-table--cabinet rnp-sheet-table--no-notes rnp-byart')}" style="${_sheetVarsStyle(cal)}">
          <thead>
            <tr><th class="rnp-th-metric"></th>${artTh}<th class="rnp-th-week rnp-th-total rnp-data-col rnp-byart-total-th">ИТОГ<small>за период</small></th></tr>
          </thead>
          <tbody>${sections}</tbody>
        </table>`;
    }

    function _buildGeneralTableHTML(active, cal) {
        _metricRowSeq = 0;
        let cols = _buildCabinetCols(active, cal);
        // «ИТОГ за период» в конце таблицы, как у отдельного артикула (только недельный вид).
        let periodExtra = 0;
        if (cal.mode !== 'month') {
            const pd = (cal._allDays || cal.days).filter(d => !d.isFuture).map(d => d.date);
            if (pd.length) {
                cols = cols.concat([{ type: 'period', isPeriodCol: true, colKey: 'period-total', date: pd[pd.length - 1], dates: pd, data: _cabinetAggWeek(active, pd) }]);
                periodExtra = 1;
            }
        }
        const ahead = _withPlanAhead(cols, cal, !!periodExtra);
        cols = ahead.cols; cal = ahead.cal;
        const galleryCls = cal.mode === 'month' ? ' rnp-sheet-table--months' : '';
        const headRows = _notesVisible ? 4 : 3;
        const notesRow = _notesVisible ? `<tr class="rnp-notes-head-row">${_buildNotesHeadCells(cols, CABINET_ART)}</tr>` : '';
        const noNotesCls = _notesVisible ? '' : ' rnp-sheet-table--no-notes';
        const firstTimelineIdx = cols.findIndex(c => c.type === 'day' || c.type === 'month');

        if (cal.mode === 'month') {
            const monthThs = cal.months.map((m, i) => {
                const cls = ['rnp-th-month-col', 'rnp-month-col', m.isCurrent ? 'is-current' : '', m.isFuture ? 'rnp-th-future' : '', i === 0 ? 'rnp-cell-month-start' : ''].filter(Boolean).join(' ');
                return `<th class="rnp-th-date ${cls}" title="${m.fullName}">${m.label}</th>`;
            }).join('');
            const totalSt = _stickyColAttrs(0, cols, 11, 31);
            const totalTh = `<th class="rnp-th-week rnp-th-total rnp-data-col${totalSt.cls}"${totalSt.style ? ` style="${totalSt.style}"` : ''}>ИТОГ</th>`;
            const monthSubs = cal.months.map(m => `<th class="rnp-th-dow rnp-month-col${m.isCurrent ? ' is-current' : ''}">${m.dayCount} дн</th>`).join('');
            return `<table class="${_sheetTableClass(` rnp-sheet-table--cabinet${galleryCls}${noNotesCls}`)}" style="${_sheetVarsStyle(cal)}">
          ${_colgroupHTML(cal)}
          <thead>
            <tr class="rnp-cal-quarter-row">
              ${_buildGeneralHeadMeta()}
              <th class="rnp-th-spark" rowspan="${headRows}"></th>
              <th class="rnp-th-year-band" colspan="${cols.length}">${_monthStickLabel(cal.rangeLabel, _leftFrozenPx(cal))}</th>
            </tr>
            <tr class="rnp-cal-date-row">${totalTh}${monthThs}</tr>
            <tr class="rnp-dow-head-row"><th class="rnp-th-dow rnp-data-col${totalSt.cls}"${totalSt.style ? ` style="${totalSt.style}"` : ''}></th>${monthSubs}</tr>
            ${notesRow}
          </thead>
          <tbody>
            ${_sectionsForView().map(s => _renderSection(s, cols, CABINET_ART, firstTimelineIdx)).join('')}
            ${_buildCabinetRateRow(cols, active)}
          </tbody>
        </table>`;
        }

        const nPrev = cal.weeks.length + (cal.weeks.length ? 1 : 0);
        const nCurr = cal.days.length;
        const weekThs = cal.weeks.map((w, wi) => {
            const st = _stickyColAttrs(wi, cols, 11, 30);
            return `<th class="rnp-th-week rnp-data-col${st.cls}"${st.style ? ` style="${st.style}"` : ''}>${w.label || ('Нед ' + w.weekNum)}</th>`;
        }).join('');
        const totalCi = cal.weeks.length;
        const totalSt = totalCi < cols.length ? _stickyColAttrs(totalCi, cols, 11, 31) : { cls: '', style: '' };
        const totalTh = cal.weeks.length ? `<th class="rnp-th-week rnp-th-total rnp-data-col${totalSt.cls}"${totalSt.style ? ` style="${totalSt.style}"` : ''}>ИТОГ</th>` : '';
        const dayThs = cal.days.map((d, i) => `<th class="rnp-th-date rnp-day-col${d.isToday ? ' today' : ''}${d.isFuture ? ' rnp-th-future' : ''}${i === 0 ? ' rnp-cell-month-start' : ''}">${d.label}</th>`).join('');
        const dowWeeks = cal.weeks.map((w, wi) => {
            const st = _stickyColAttrs(wi, cols, 11, 29);
            return `<th class="rnp-th-dow rnp-data-col${st.cls}"${st.style ? ` style="${st.style}"` : ''}></th>`;
        }).join('');
        const dowTotalSt = totalCi < cols.length ? _stickyColAttrs(totalCi, cols, 11, 29) : { cls: '', style: '' };
        const dowTotal = cal.weeks.length ? `<th class="rnp-th-dow rnp-data-col${dowTotalSt.cls}"${dowTotalSt.style ? ` style="${dowTotalSt.style}"` : ''}></th>` : '';
        const dowDays = cal.days.map(d => `<th class="rnp-th-dow rnp-day-col">${d.dow || ''}</th>`).join('');

        return `<table class="${_sheetTableClass(` rnp-sheet-table--cabinet${galleryCls}${noNotesCls}`)}" style="${_sheetVarsStyle(cal)}">
          ${_colgroupHTML(cal, periodExtra)}
          <thead>
            <tr class="rnp-cal-month-row">
              ${_buildGeneralHeadMeta()}
              <th class="rnp-th-spark" rowspan="${headRows}"></th>
              ${nPrev ? `<th class="rnp-th-month rnp-th-month-prev" colspan="${nPrev}" style="left:${_metricW() + _sparkW()}px">${cal.prevName}</th>` : ''}
              <th class="rnp-th-month rnp-th-month-curr" colspan="${nCurr}">${_monthStickLabel(cal.currName, _leftFrozenPx(cal), ahead.btn)}</th>
              ${periodExtra ? `<th class="rnp-th-week rnp-th-total rnp-data-col rnp-period-total-th" rowspan="${headRows}">ИТОГ<small>за период</small></th>` : ''}
              ${ahead.month}
            </tr>
            <tr class="rnp-cal-date-row">${weekThs}${totalTh}${dayThs}${ahead.dates}</tr>
            <tr class="rnp-dow-head-row">${dowWeeks}${dowTotal}${dowDays}${ahead.dow}</tr>
            ${notesRow}
          </thead>
          <tbody>
            ${_sectionsForView().map(s => _renderSection(s, cols, CABINET_ART, firstTimelineIdx)).join('')}
            ${_buildCabinetRateRow(cols, active)}
          </tbody>
        </table>`;
    }

    function _stockCollapseTitle(stockBySize) {
        const n = _schemeWhTotals(stockBySize).total;
        return `Остатки · ${n}`;
    }

    function _buildLeftPanelHTML(art, stockBySize, rawData, cal, widthPx) {
        const st = widthPx ? ` style="width:${widthPx}px;max-width:${widthPx}px"` : '';
        return `<div class="rnp-head-left-stack"${st}>
          ${_buildKpiTopHTML(art, stockBySize, rawData, cal)}
        </div>`;
    }

    // Ширина замороженной части в px — ровно сумма ширин колонок под ней.
    // Шапка (фото/KPI/размеры) обязана уложиться в неё, иначе таблица
    // растягивает frozen-колонки, и sticky-смещения (посчитанные из тех же
    // констант) перестают совпадать с реальными позициями при скролле.
    function _leftFrozenPx(cal) {
        const base = _metricW() + _sparkW();
        if (_isNarrow()) return base;
        if (cal.mode === 'month') return base + _frozenWeekW();
        const weeks = cal.weeks.length;
        if (weeks) return base + weeks * _frozenWeekW() + _frozenWeekW();
        return base;
    }

    /** Подпись месяца/года, которая остаётся у края прокрутки справа,
     *  а не уезжает вместе с днями под липкие недели. */
    function _monthStickLabel(text, leftPx, extra) {
        const safe = String(text || '').replace(/</g, '&lt;');
        return `<span class="rnp-th-month-stick" style="left:${leftPx}px">${safe}${extra || ''}</span>`;
    }

    function _buildWideHeadHTML(art, stockBySize, rawData, cal) {
        return `<div class="rnp-article-panel rnp-article-panel--wide">
          <div class="rnp-head-wide rnp-head-wide--stocks">
            <div class="rnp-head-wide-info">${_buildInfoBlockHTML(art, rawData, cal)}</div>
            <div class="rnp-head-wide-stocks">
              <div class="rnp-stock-scheme-wrap" data-nm="${art.nm_id}">${_stockSchemeInnerHTML(art, stockBySize)}</div>
            </div>
            <div class="rnp-head-wide-photos">${_buildMarqueeHTML(art, cal, { allPhotos: true })}</div>
          </div>
        </div>`;
    }

    function _buildSheetHeadRows(art, stockBySize, rawData, cal) {
        if (!_isPhone()) return '';
        if (_needsWideHead(cal)) return '';
        const leftSpan = _leftFrozenSpan(cal);
        const nTimeline = _headMarqueeSpan(cal);
        const leftPx = _leftFrozenPx(cal);
        const lifted = _isNarrow();
        const leftInner = lifted ? '' : _buildLeftPanelHTML(art, stockBySize, rawData, cal, leftPx);
        const leftCls = lifted ? ' rnp-head-left--lifted' : '';

        return `
            <tr class="rnp-head-panel">
              <th colspan="${leftSpan}" class="rnp-head-left${leftCls}" style="width:${leftPx}px;min-width:${leftPx}px;max-width:${leftPx}px">${leftInner}</th>
              <th colspan="${nTimeline}" class="rnp-head-marquee">${_buildMarqueeHTML(art, cal)}</th>
            </tr>`;
    }

    function _frozenLeft(ci, cols) {
        if (_isNarrow()) return null;
        const col = cols[ci];
        if (!col) return null;
        const base = _metricW() + _sparkW();
        if (col.type === 'week') {
            const wi = cols.slice(0, ci).filter(c => c.type === 'week').length;
            return base + wi * _frozenWeekW();
        }
        if (col.type === 'total') {
            const weekCount = cols.filter(c => c.type === 'week').length;
            if (!weekCount && cols[0]?.type === 'total') return base;
            return base + weekCount * _frozenWeekW();
        }
        return null;
    }

    function _stickyColAttrs(ci, cols, zBody = 11, zHead = 28) {
        const left = _frozenLeft(ci, cols);
        if (left == null) return { cls: '', style: '' };
        const isTotal = cols[ci]?.type === 'total';
        return {
            cls: ` rnp-col-sticky${isTotal ? ' rnp-col-sticky-total' : ''}`,
            style: `left:${left}px;z-index:${zHead}`,
        };
    }

    function _stickyDataAttrs(ci, cols) {
        const left = _frozenLeft(ci, cols);
        if (left == null) return { cls: '', style: '' };
        const isTotal = cols[ci]?.type === 'total';
        return {
            cls: ` rnp-col-sticky${isTotal ? ' rnp-col-sticky-total' : ''}`,
            style: `left:${left}px;z-index:11`,
        };
    }

    const _NOTE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/></svg>';

    function _buildNotesHeadCells(cols, art) {
        const nmId = art.nm_id;
        return cols.map((col, ci) => {
            if (col.isPeriodCol) return '';
            const d = col.date || col.colKey || col.weekStart;
            const text = (_notesCache[nmId]?.[d]?.text || '').replace(/"/g, '&quot;');
            const tip = _noteTip(nmId, d).replace(/"/g, '&quot;');
            const st = _stickyColAttrs(ci, cols, 11, 27);
            const colCls = col.type === 'day' ? 'rnp-day-col' : 'rnp-data-col';
            const has = !!(_notesCache[nmId]?.[d]?.text || '').trim() || !!_notesCache[nmId]?.[d]?.image;
            return `<th class="rnp-th-note ${colCls}${st.cls}"${st.style ? ` style="${st.style}"` : ''}>
              <button type="button" class="rnp-note-input${has ? ' has-note' : ''}" data-nm="${nmId}" data-date="${d}"
                aria-label="${has ? 'Комментарий к дате' : 'Добавить комментарий'}">${has ? _NOTE_ICON : '+'}</button>
            </th>`;
        }).join('');
    }

    function _periodChipLabel() {
        if (_extRange) {
            const f = _extRange.from.split('-'), t = _extRange.to.split('-');
            return f[0] === t[0] && f[1] === t[1] && f[2] === t[2] ? `${t[2]}.${t[1]}.${t[0]}` : `${f[2]}.${f[1]} — ${t[2]}.${t[1]}.${t[0]}`;
        }
        const d = _refDate() || new Date();
        const month = _capMonth(d.toLocaleString('ru', { month: 'long', year: 'numeric' }));
        return `${_refMonthKey ? '' : 'Текущий · '}${month}`;
    }

    function _settingsGearSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>`;
    }

    function _planSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2"></rect>
            <path d="M16 2v4M8 2v4M3 10h18"></path>
            <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>
        </svg>`;
    }

    function _excelSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <path d="M3 9h18M3 15h18M9 3v18M15 3v18"></path>
        </svg>`;
    }

    function _planFactSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <path d="M12 3v18M3 9h18"></path>
            <path d="M6 14h3M6 17h2"></path>
            <path d="M15 14h3M15 17h2"></path>
        </svg>`;
    }

    function _editSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"></path>
            <path d="M15.5 3.5a2.12 2.12 0 0 1 3 3L10 15l-4 1 1-4Z"></path>
            <path d="M8 7h4"></path>
        </svg>`;
    }


    function _compareSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <path d="M12 3v18"></path>
        </svg>`;
    }

    function _noteSvg() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 3h10l4 4v14H5z"></path><path d="M14 3v5h5"></path><path d="M8.5 13h7M8.5 17h5"></path>
        </svg>`;
    }

    function _toolIconBtn(extraClass, title, svg, onclick) {
        const cls = extraClass ? ` ${extraClass}` : '';
        return `<button type="button" class="rnp-tool-icon${cls}" title="${title}" aria-label="${title}" onclick="${onclick}">${svg}</button>`;
    }

    function _compareMonthMenuHtml() {
        if (_planPeriod === 'month' && !_isPhone()) return '';
        const choices = _compareMonthChoices();
        const prev = choices[0];
        const rest = choices.slice(1);
        const on = _compareMonthKey ? ' is-on' : '';
        const menuOpen = _compareMonthMenuOpen ? ' is-open' : '';
        const picked = choices.find(m => m.key === _compareMonthKey);
        const title = picked
            ? `Сравнение: ${picked.label}`
            : (prev ? `Сравнить с ${prev.with}` : 'Сравнить с другим месяцем');
        const noneOn = !_compareMonthKey ? ' is-on' : '';
        const prevOn = prev && _compareMonthKey === prev.key ? ' is-on' : '';
        const others = rest.map(m => {
            const sel = _compareMonthKey === m.key ? ' is-on' : '';
            return `<button type="button" class="rnp-compare-month-item${sel}" role="option" aria-selected="${sel ? 'true' : 'false'}" onclick="RNP.setCompareMonth('${m.key}')">${m.label}</button>`;
        }).join('');
        return `<div class="rnp-compare-month-wrap">
            <button type="button" class="rnp-tool-icon rnp-compare-month-btn${on}${menuOpen}" title="${title}" aria-label="${title}" aria-haspopup="listbox" aria-expanded="${_compareMonthMenuOpen ? 'true' : 'false'}" onclick="RNP.toggleCompareMonthMenu(event)">${_compareSvg()}</button>
            <div class="rnp-compare-month-menu${menuOpen}" role="listbox">
              <button type="button" class="rnp-compare-month-item${noneOn}" role="option" aria-selected="${!_compareMonthKey ? 'true' : 'false'}" onclick="RNP.setCompareMonth('')">Только этот месяц</button>
              ${prev ? `<button type="button" class="rnp-compare-month-item rnp-compare-month-suggest${prevOn}" role="option" aria-selected="${prevOn ? 'true' : 'false'}" onclick="RNP.setCompareMonth('${prev.key}')">Сравнить с ${prev.with}</button>` : ''}
              ${rest.length ? `<div class="rnp-compare-month-label">Другие месяцы</div>${others}` : ''}
            </div>
          </div>`;
    }

    // Кнопка «Скрыть» (владелец, 24 ноября 2026, вместо «Сравнить с октябрём»): пока зажата, фото, названия и артикулы размыты (html[data-nr-privacy]), цифры остаются; отпустили, и всё вернулось.
    // Прежнее меню сравнения месяцев (_compareMonthMenuHtml) оставлено в коде, но на странице его нет.
    function _blurBtnHtml() {
        return `<button type="button" class="rnp-tool-icon rnp-blur-btn" title="Зажмите: скрыть фото и названия" aria-label="Скрыть фото и названия, пока кнопка зажата"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"></path><circle cx="12" cy="12" r="2.6"></circle><path d="M4 4l16 16"></path></svg></button>`;
    }
    function _bindBlurHold() {
        if (window.__nrBlurBound) return;
        window.__nrBlurBound = true;
        const root = document.documentElement;
        const btnOf = (e) => (e.target && e.target.closest ? e.target.closest('.rnp-blur-btn') : null);
        const on = () => { root.setAttribute('data-nr-privacy', '1'); document.querySelectorAll('.rnp-blur-btn').forEach((b) => b.classList.add('is-on')); };
        const off = () => { root.removeAttribute('data-nr-privacy'); document.querySelectorAll('.rnp-blur-btn').forEach((b) => b.classList.remove('is-on')); };
        document.addEventListener('pointerdown', (e) => { const b = btnOf(e); if (!b) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* без захвата */ } on(); }, true);
        ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, off, true));
        document.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && btnOf(e)) { e.preventDefault(); on(); } }, true);
        document.addEventListener('keyup', (e) => { if ((e.key === ' ' || e.key === 'Enter') && btnOf(e)) off(); }, true);
        document.addEventListener('contextmenu', (e) => { if (btnOf(e)) e.preventDefault(); }, true);
        window.addEventListener('blur', off);
        document.addEventListener('visibilitychange', () => { if (document.hidden) off(); });
    }

    function _iconToolsHtml() {
        const planTitle = _planPeriod === 'month'
            ? 'Скопировать план с прошлого месяца'
            : 'Скопировать план с прошлой недели';
        const editOn = _editMode ? ' is-on active' : '';
        const editTitle = _editMode ? 'Готово' : 'Редактировать';
        return `<div class="rnp-tool-icons">
            ${_blurBtnHtml()}
            ${_toolIconBtn('rnp-copy-plan-btn', planTitle, _planSvg(), 'RNP.copyPlanFromPrevWeek()')}
            ${_toolIconBtn('rnp-export-excel-btn', 'Скачать Excel', _excelSvg(), 'RNP.exportExcel()')}
            ${_toolIconBtn(`rnp-edit-mode-btn${editOn}`, editTitle, _editSvg(), 'RNP.toggleEditMode()')}
            <button type="button" class="rnp-settings-gear" title="Настройки РНП" aria-label="Настройки РНП" onclick="RNP.openSettings()">${_settingsGearSvg()}</button>
        </div>`;
    }

    function _buildPhoneActionBar() {
        return `<div class="rnp-action-bar rnp-action-bar--phone" data-bar-v="5">
          <div class="rnp-period-chip">
            <span class="rnp-period-chip-text">${_periodChipLabel()}</span>
          </div>
          ${_iconToolsHtml()}
        </div>`;
    }

    function _settingsPhoneToolsHtml() {
        // Секции, «План → неделя/месяц» и месяц убраны: период выбирается датами в шапке.
        return '';
    }

    function _buildActionBar(active) {
        return `${_buildPhoneActionBar()}<div class="rnp-action-bar rnp-action-bar--desktop" data-bar-v="5">
          <span id="rnp-freshness" hidden></span>
          ${_iconToolsHtml()}
        </div>`;
    }

    function _summaryRowHtml(a, cal) {
        const raw = _dataCache[a.nm_id] || {};
        const kpi = _periodSummary(a, raw, cal);
        const m = _metricsCache.get(String(a.nm_id));
        const st = _syncStatus(a.nm_id);
        const stock = _stockCache[a.nm_id] || {};
        const stockTotal = _stockTotals(stock).total || (m ? m.stock + m.inWayTo + m.inWayFrom : 0);
        const alerts = _buildAlerts(a, stock, kpi);
        if (m?.turnoverDays != null && m.turnoverDays > 60) {
            alerts.push({ type: 'warn', text: `Оборач. ${m.turnoverDays} дн.` });
        }
        const planCls = (kpi.plan_orders_pct || 0) >= 100 ? 'var(--green)' : (kpi.plan_orders_pct || 0) < 80 ? 'var(--red)' : 'var(--text-primary)';
        const profitCls = (kpi.profit || 0) >= 0 ? 'var(--green)' : 'var(--red)';
        const orders = kpi.orders_count || m?.ordersCount || 0;
        return `<tr class="rnp-summary-row" data-key="row-${a.nm_id}" onclick="RNP.pick(${a.nm_id})" title="WB ${a.nm_id}">
          <td>${_syncDot(st.level)}</td>
          <td>${_imgHtml(a, '', 'c246x328', 'width:28px;height:36px;border-radius:4px;object-fit:contain')}</td>
          <td class="rnp-summary-name">${_sellerArticle(a)}</td>
          <td style="color:var(--text-muted)">${a.nm_id}</td>
          <td>${Math.round(orders)}</td>
          <td style="color:${planCls}">${kpi.plan_orders_pct ? kpi.plan_orders_pct.toFixed(0) + '%' : '—'}</td>
          <td style="color:${profitCls}">${Math.round(kpi.profit || 0).toLocaleString('ru')}</td>
          <td>${kpi.margin_pct ? kpi.margin_pct.toFixed(1) + '%' : '—'}</td>
          <td>${kpi.drr_pct ? kpi.drr_pct.toFixed(1) + '%' : '—'}</td>
          <td>${stockTotal}</td>
          <td>${alerts.length ? alerts.map(x => x.text).join('; ') : '—'}</td>
        </tr>`;
    }

    function _buildSummaryRowsHTML(active, cal) {
        const groups = _groupByCategory(active);
        return groups.map(([cat, list]) => {
            const collapsed = _isCatCollapsed(cat);
            const catEsc = cat.replace(/'/g, "\\'");
            const catKey = 'cat-' + cat.replace(/"/g, '&quot;');
            const headerRow = `<tr class="rnp-summary-cat-row${collapsed ? ' collapsed' : ''}" data-key="${catKey}" onclick="RNP.toggleCategory('${catEsc}')">
              <td colspan="11">
                <span class="rnp-cat-arrow">${collapsed ? '▸' : '▾'}</span>
                <span class="rnp-cat-name">${cat.replace(/</g, '&lt;')}</span>
                <span class="rnp-cat-count">${list.length}</span>
              </td>
            </tr>`;
            const dataRows = collapsed ? '' : list.map(a => _summaryRowHtml(a, cal)).join('');
            return headerRow + dataRows;
        }).join('');
    }

    function _buildSummaryHTML(active, cal) {
        const body = _buildSummaryRowsHTML(active, cal);
        return `<div class="rnp-table-scroll" style="padding:8px">
          <table class="rnp-summary-table">
            <thead><tr>
              <th></th><th></th><th style="text-align:left">Товар</th><th>nmId</th>
              <th>Заказы</th><th>План%</th><th>Прибыль</th><th>Маржа</th><th>ДРР</th><th>Остаток</th><th>Алерты</th>
            </tr></thead>
            <tbody>${body}</tbody>
          </table>
          <p style="font-size:10px;color:var(--text-muted);margin-top:8px">Клик по строке → открыть артикул · Клик по группе → свернуть/развернуть</p>
        </div>`;
    }

    function _updateTabHighlight() {
        document.querySelectorAll('.rnp-sheet-tab').forEach(tab => {
            const key = (tab.getAttribute('onclick') || '').match(/pick\('(general|byart|logi|summary)'\)/)?.[1];
            if (key) tab.classList.toggle('active', (key === 'general' && _activeNm === GENERAL_TAB) || (key === 'summary' && _activeNm === SUMMARY_TAB) || (key === 'byart' && _activeNm === BYART_TAB) || (key === 'logi' && _activeNm === LOGI_TAB));
        });
        _paintSel();
    }

    function _isSel(g) { return !!g && String(g).startsWith(SEL_PREFIX); }
    function _inGroup(a, g) { return _isSel(g) ? String(g).slice(SEL_PREFIX.length).split(',').includes(String(a.nm_id)) : _articleCategory(a) === g; }
    function _groupTitle(prefix) { return _isSel(_activeGroup) ? 'Выбрано: ' + String(_activeGroup).slice(SEL_PREFIX.length).split(',').length : prefix + ' «' + _activeGroup + '»'; }
    /** Что сейчас выбрано в полосе фото (nm строками); пусто = всё. */
    function _selection() {
        if (_colView()) return _viewSelNow();
        if (_activeNm === GENERAL_TAB) return _activeGroup ? _rnpVisibleArticles().filter(a => _inGroup(a, _activeGroup)).map(a => String(a.nm_id)) : [];
        return Number(_activeNm) > 0 ? [String(_activeNm)] : [];
    }
    function _selKey() { return 'nr_rnp_sel_' + (_cab || ''); }
    // «По артикулам» и «Логистика»: выбор в полосе оставляет в таблице только эти колонки, вид не меняется (владелец, 28 декабря 2026)
    let _viewSel = null, _viewSelCab = null; // nm строками; пусто = все
    const _colView = () => _activeNm === BYART_TAB || _activeNm === LOGI_TAB;
    const _viewSelKey = () => 'nr_rnp_cols_' + (_cab || '');
    function _viewSelNow() {
        if (_viewSelCab !== _cab || !_viewSel) { _viewSelCab = _cab; try { _viewSel = JSON.parse(localStorage.getItem(_viewSelKey()) || '[]'); } catch (e) { _viewSel = []; } if (!Array.isArray(_viewSel)) _viewSel = []; }
        if (!_viewSel.length) return _viewSel;
        const vis = new Set(_rnpVisibleArticles().map(a => String(a.nm_id)));
        return _viewSel.filter(n => vis.has(n));
    }
    function _viewArts(active) { const s = _viewSelNow(); return s.length ? active.filter(a => s.includes(String(a.nm_id))) : active; }
    async function _applyViewSel(nms) {
        _viewSelCab = _cab; _viewSel = nms;
        try { localStorage.setItem(_viewSelKey(), JSON.stringify(nms)); } catch (e) { /* без памяти */ }
        _updateTabHighlight();
        await _afterPaint();
        await _renderActiveTable();
    }
    function _applySel(nms) {
        if (_colView()) return _applyViewSel(nms);
        if (!nms.length) return pick('general');
        if (nms.length === 1) return pick(Number(nms[0]));
        const whole = _groupByCategory(_rnpVisibleArticles()).find(([c, list]) => c !== UNCATEGORIZED && list.length === nms.length && list.every(a => nms.includes(String(a.nm_id))));
        return pick('general', whole ? whole[0] : SEL_PREFIX + nms.join(','));
    }
    function _toggleSel(add) {
        const cur = _selection(), full = add.every(n => cur.includes(n)), rest = cur.filter(n => !add.includes(n));
        return _applySel(full ? rest : rest.concat(add));
    }
    /** Нажатие на фото в полосе: добавляет артикул к выбору или убирает. */
    function tog(nmId) {
        if (_isPhone() && !_colView()) return pick(nmId);
        return _toggleSel([String(nmId)]);
    }
    function togGroup(cat) {
        return _toggleSel(_rnpVisibleArticles().filter(a => _articleCategory(a) === cat).map(a => String(a.nm_id)));
    }
    function _paintSel() {
        const cur = _selection();
        const all = document.querySelector('.rnp-all-btn[onclick*="RNP."]');
        if (all) all.classList.toggle('active', _colView() ? !cur.length : (_activeNm === GENERAL_TAB && !_activeGroup));
        document.querySelectorAll('.rnp-sheet-tab[data-nm]').forEach(t => t.classList.toggle('active', cur.includes(t.getAttribute('data-nm'))));
        document.querySelectorAll('.rnp-cat-group').forEach(g => {
            const sg = g.querySelector('.rnp-cat-sigma'), cat = g.getAttribute('data-cat'); if (!sg || cat == null) return;
            const list = g.querySelectorAll('.rnp-sheet-tab[data-nm]');
            sg.classList.toggle('active', (list.length > 0 && Array.from(list).every(t => cur.includes(t.getAttribute('data-nm')))));
        });
    }

    function _renderTabsHTML(active, opts = {}) {
        const lite = opts.lite || active.length > 40;
        const genActive = _activeNm === GENERAL_TAB && !_activeGroup;
        const chosen = _selection();
        const groups = _groupByCategory(active);
        const groupsHtml = groups.map(([cat, list]) => {
            const collapsed = _isCatCollapsed(cat);
            const hasActive = list.some(a => a.nm_id == _activeNm);
            const catEsc = cat.replace(/'/g, "\\'");
            // Рендерим список всегда (даже свёрнутый) — сворачивание/разворачивание тогда можно
            // переключить одним классом в DOM (см. toggleCategory), без полной перерисовки панели
            // вкладок, которая раньше заметно лагала на кабинетах с десятками артикулов.
            const tabsHtml = list.map(a => {
                const heavy = lite || list.length > 25;
                const st = heavy ? { level: 'green' } : _syncStatus(a.nm_id);
                const label = _sellerArticle(a);
                // Вкладка артикула — только главное фото (картинки грузятся лениво, поэтому и в больших кабинетах).
                const img = _imgHtml(a, 'rnp-tab-img', 'c246x328');
                return `<div class="rnp-sheet-tab${chosen.includes(String(a.nm_id)) ? ' active' : ''}${img ? ' rnp-tab-photoonly' : ''}" data-nm="${a.nm_id}" onclick="RNP.tog(${a.nm_id})" title="${label.replace(/"/g, '&quot;')} · WB ${a.nm_id}">
                  ${_syncDot(st.level)}${img}
                  <span class="rnp-tab-label">${label.replace(/</g, '&lt;')}</span>
                </div>`;
            }).join('');
            const dragAttr = _editMode && cat !== UNCATEGORIZED ? ' draggable="true"' : '';
            const catAttr = cat.replace(/"/g, '&quot;');
            // Группа одной плашкой (и на телефоне), вместо названия число артикулов, нажали на число — выбрана вся группа (владелец, 28 декабря 2026)
            if (!_editMode) return `<div class="rnp-cat-group rnp-cat-pill" data-cat="${catAttr}"><button type="button" class="rnp-cat-sigma rnp-cat-n${list.every(a => chosen.includes(String(a.nm_id))) ? ' active' : ''}" onclick="event.stopPropagation();RNP.togGroup('${catEsc}')" title="${catAttr}: выбрать всю группу" aria-label="${catAttr}: выбрать всю группу">${list.length}</button><div class="rnp-cat-tabs">${tabsHtml}</div></div>`;
            return `<div class="rnp-cat-group${collapsed ? ' collapsed' : ''}${_editMode ? ' is-editable' : ''}" data-cat="${catAttr}"${dragAttr}>
              <div class="rnp-cat-header${hasActive ? ' has-active' : ''}" onclick="RNP.toggleCategory('${catEsc}')" title="Перетащите, чтобы поменять порядок групп">
                ${_editMode && cat !== UNCATEGORIZED ? '<span class="rnp-cat-grip" aria-hidden="true">⋮⋮</span>' : ''}
                <span class="rnp-cat-arrow">${collapsed ? '▸' : '▾'}</span>
                <span class="rnp-cat-name">${cat.replace(/</g, '&lt;')}</span>
                <span class="rnp-cat-count">${list.length}</span>
                ${cat !== UNCATEGORIZED && !_editMode ? `<button type="button" class="rnp-cat-sigma${list.every(a => chosen.includes(String(a.nm_id))) ? ' active' : ''}" onclick="event.stopPropagation();RNP.togGroup('${catEsc}')" title="Общее по группе" aria-label="Общее по группе"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg></button>` : ''}
              </div>
              <div class="rnp-cat-tabs">${tabsHtml}</div>
            </div>`;
        }).join('');
        // Вместо текстовых «Общий» и «Общее по артикулам» одна таблетка из иконок + «Логистика» (владелец, 10 декабря 2026).
        const ICO = {
            general: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>',
            byart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
            logi: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
        };
        const vt = (key, cls, on, title) => `<div class="rnp-sheet-tab ${cls}${on ? ' active' : ''}" role="button" tabindex="0" onclick="RNP.pick('${key}')" title="${title}" aria-label="${title}">${ICO[key]}<span class="rnp-vt-sr">${title}</span></div>`;
        // План/факт и Планирование это отдельные страницы, значки в том же переключателе (владелец, 22 декабря 2026)
        const pg = (fn, title, ico) => `<div class="rnp-sheet-tab" role="button" tabindex="0" onclick="RNP.${fn}()" title="${title}" aria-label="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${ico}</svg><span class="rnp-vt-sr">${title}</span></div>`;
        const pages = pg('openPlanFact', 'План/факт', '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>') + pg('openPlanning', 'Планирование', '<path d="M4 6h9M4 12h6M4 18h5"/><path d="M13 18.5l.6-3 6-6 2.4 2.4-6 6z"/>') + (_opxOn() ? pg('openFinRep', 'Финансовый отчёт', '<path d="M5 3.5h14v17l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8.5h6M9 12.5h6"/>') : '');
        const allBtn = !_editMode ? `<button type="button" class="rnp-all-btn${(_colView() ? !chosen.length : (_activeNm === GENERAL_TAB && !_activeGroup)) ? ' active' : ''}" onclick="RNP.allBtn()" title="Общее по всем артикулам" aria-label="Общее"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg><span>${active.length}</span></button>` : '';
        if (_isPhone()) return `<div class="rnp-vpill">${vt('general', 'rnp-tab-general', genActive, 'Общий')}${vt('logi', 'rnp-tab-logi', _activeNm === LOGI_TAB, 'Логистика')}${pages}</div>` + allBtn + groupsHtml;
        return `<div class="rnp-pin"><div class="rnp-vpill">${vt('general', 'rnp-tab-general', _activeNm === GENERAL_TAB, 'Общий')}${vt('byart', 'rnp-tab-byart', _activeNm === BYART_TAB, 'Общее по артикулам')}${vt('logi', 'rnp-tab-logi', _activeNm === LOGI_TAB, 'Логистика')}${pages}</div>
          ${allBtn}</div>${groupsHtml}`;
    }

    function _isCabinetView() {
        return _activeNm === GENERAL_TAB || _activeNm === SUMMARY_TAB;
    }

    function _refreshTabsBar() {
        const wrap = document.getElementById('rnp-sheet-tabs');
        if (!wrap) return;
        const active = _rnpVisibleArticles();
        wrap.innerHTML = _renderTabsHTML(active, { lite: active.length > 40 });
    }

    function _refreshActionBar() {
        const wrap = document.getElementById('rnp-action-bar-wrap');
        if (!wrap) return;
        wrap.innerHTML = _buildActionBar(_rnpVisibleArticles());
    }

    function _csvCell(v) {
        const s = String(v ?? '').replace(/"/g, '""');
        return `"${s}"`;
    }

    function _downloadBlob(filename, content, mime) {
        const blob = new Blob([content], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
    }

    function exportExcel() {
        const cal = _buildCalendar();
        const sep = ';';
        const BOM = '\uFEFF';
        if (_activeNm === SUMMARY_TAB) {
            const active = _rnpVisibleArticles();
            const header = ['Статус', 'Артикул продавца', 'Артикул WB', 'Заказы', 'План%', 'Прибыль', 'Маржа%', 'ДРР%', 'Остаток', 'Алерты'];
            const lines = [header.map(_csvCell).join(sep)];
            active.forEach(a => {
                const kpi = _periodSummary(a, _dataCache[a.nm_id] || {}, cal);
                const st = _syncStatus(a.nm_id);
                const alerts = _buildAlerts(a, _stockCache[a.nm_id] || {}, kpi);
                lines.push([
                    st.label, _sellerArticle(a), a.nm_id,
                    kpi.orders_count || 0, (kpi.plan_orders_pct || 0).toFixed(1),
                    Math.round(kpi.profit || 0), (kpi.margin_pct || 0).toFixed(1),
                    (kpi.drr_pct || 0).toFixed(1), _stockTotals(_stockCache[a.nm_id] || {}).total,
                    alerts.map(x => x.text).join(', ')
                ].map(_csvCell).join(sep));
            });
            _downloadBlob(`RNP_сводная_${cal.todayStr}.csv`, BOM + lines.join('\n'), 'text/csv;charset=utf-8');
            return;
        }
        const art = _articles.find(a => a.nm_id == _activeNm);
        if (!art) return;
        const raw = _dataCache[art.nm_id] || {};
        const cols = _buildCols(raw, art, cal);
        const header = ['Метрика', ...cols.map(c => c.label)];
        const lines = [header.map(_csvCell).join(sep)];
        _sectionsForView().forEach(sec => {
            lines.push([_secLabel(sec), ...cols.map(() => '')].map(_csvCell).join(sep));
            _sectionRows(sec, art).forEach(m => {
                const vals = cols.map(c => {
                    if (m.isPlan) { const pv = _planVal(art, m.key, c.dates || [c.colKey]); return pv === '' ? '' : _planShow(pv, m.type); }
                    const v = c.data?.[m.key];
                    return v != null && v !== '' ? _fmt(v, m.type) || v : '';
                });
                lines.push([m.label, ...vals].map(_csvCell).join(sep));
            });
        });
        _downloadBlob(`RNP_${_sellerArticle(art)}_${cal.todayStr}.csv`, BOM + lines.join('\n'), 'text/csv;charset=utf-8');
    }

    /** Задача 3: copies previous week/month's daily `rnp_plans` rows into the
     *  current period (day-for-day, ±7 days for week mode / same day-of-month,
     *  clamped, for month mode) via a single batch upsert. Superseded as the
     *  primary editing surface by the "Планирование" tab, but kept as a handy
     *  bulk-fill shortcut while working inside RNP itself. */
    async function copyPlanFromPrevWeek() {
        const art = _articles.find(a => a.nm_id == _activeNm);
        if (!art || _activeNm === SUMMARY_TAB || !_db || !_cab) return;
        const cal = _buildCalendar();
        const byDate = _planCache[art.nm_id] || {};
        const hasPlan = (dt) => byDate[dt] && Object.values(PLAN_KEY_TO_COLUMN).some(c => byDate[dt][c] != null);

        let pairs = [];
        if (cal.mode === 'month') {
            const cur = cal.months.find(m => m.isCurrent) || cal.months.filter(m => !m.isFuture).pop();
            if (!cur) return;
            const idx = cal.months.indexOf(cur);
            if (idx <= 0) {
                _nrDialog('План не найден', 'Нет предыдущего месяца для копирования.', 'info');
                return;
            }
            const prev = cal.months[idx - 1];
            pairs = cur.dates.map((d, i) => [prev.dates[Math.min(i, prev.dates.length - 1)], d]);
            if (!pairs.some(([src]) => hasPlan(src))) {
                _nrDialog('План не найден', `Нет плана за ${prev.fullName} — заполните вручную.`, 'info');
                return;
            }
        } else {
            const curWs = _weekStartStr(cal.todayStr);
            const curWeekDates = cal.days.filter(d => _weekStartStr(d.date) === curWs).map(d => d.date);
            pairs = curWeekDates.map(d => {
                const dt = new Date(d + 'T12:00:00');
                dt.setDate(dt.getDate() - 7);
                return [dt.toISOString().split('T')[0], d];
            });
            if (!pairs.some(([src]) => hasPlan(src))) {
                _nrDialog('План не найден', 'Нет плана за прошлую неделю — заполните вручную или выберите другую неделю.', 'info');
                return;
            }
        }

        const nowIso = new Date().toISOString();
        const rows = pairs.map(([src, dest]) => {
            const srow = byDate[src];
            if (!srow) return null;
            const row = { cabinet_id: _cab, nm_id: art.nm_id, plan_date: dest, updated_at: nowIso };
            let any = false;
            Object.values(PLAN_KEY_TO_COLUMN).forEach(col => {
                if (srow[col] != null) { row[col] = srow[col]; any = true; }
            });
            return any ? row : null;
        }).filter(Boolean);
        if (!rows.length) return;

        try {
            const { error } = await _db.from('rnp_plans')
                .upsert(rows, { onConflict: 'cabinet_id,nm_id,plan_date' });
            if (error) throw error;
        } catch (e) { console.warn('[RNP] copyPlanFromPrevWeek:', e.message); _failToast('План за прошлую неделю не скопирован, попробуйте ещё раз.'); return; }

        rows.forEach(r => {
            if (!_planCache[art.nm_id]) _planCache[art.nm_id] = {};
            _planCache[art.nm_id][r.plan_date] = { ...(_planCache[art.nm_id][r.plan_date] || {}), ...r };
        });
        await _renderActiveTable();
        document.dispatchEvent(new CustomEvent('rnp-plans-changed', { detail: { source: 'rnp-copy', nmId: art.nm_id } }));
    }

    function setView(v) {
        _sectionView = v;
        try { localStorage.setItem('rnp_section_view', v); } catch (e) {}
        if (_activeNm !== SUMMARY_TAB) _renderActiveTable();
    }

    function setStrategyTab(idx) {
        _strategyTab = Number(idx) || 0;
        try { localStorage.setItem('rnp_strategy_tab', String(_strategyTab)); } catch (e) {}
        if (_activeNm !== SUMMARY_TAB) {
            _preserveRnpScroll(() => _renderActiveTable());
            requestAnimationFrame(() => {
                const el = document.querySelector(`.rnp-test-card[data-gallery-idx="${STRATEGY_TABS[_strategyTab]?.galleryIdx ?? 0}"]`);
                const scroller = el && el.closest('.rnp-marquee-wrap, .rnp-gallery-scroll, .rnp-gallery-strip');
                if (!el || !scroller) return;
                const left = el.offsetLeft - (scroller.clientWidth / 2) + (el.offsetWidth / 2);
                scroller.scrollLeft = Math.max(0, left);
            });
        }
    }

    // Тяжёлая перерисовка таблицы идёт после кадра: нажатая кнопка/вкладка успевает подсветиться, пользователь видит реакцию сразу.
    function _afterPaint() { return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); }

    function toggleNotes(on) {
        _notesVisible = !!on;
        try { localStorage.setItem('rnp_notes_visible', _notesVisible ? '1' : '0'); } catch (e) {}
        document.querySelectorAll('.rnp-notes-btn, .rnp-head-notes-btn').forEach((b) => {
            b.classList.toggle('is-on', _notesVisible);
            b.classList.toggle('active', _notesVisible);
            const t = _notesVisible ? 'Скрыть заметки по дням' : 'Заметки по дням';
            b.title = t; b.setAttribute('aria-label', t);
        });
        if (_activeNm !== SUMMARY_TAB) _afterPaint().then(() => _renderActiveTable());
    }

    function notesVisible() { return _notesVisible; }

    async function setPlanPeriod(val) {
        const next = val === 'month' ? 'month' : 'week';
        if (next === _planPeriod) return;
        _planPeriod = next;
        try { localStorage.setItem('rnp_plan_period', _planPeriod); } catch (e) {}
        _dataCache = {}; _rangeDone.clear();
        const active = _articles.filter(a => a.is_active);
        await _loadAllDailyData(active.map(a => a.nm_id));
        _refreshActionBar();
        await _renderActiveTable();
    }

    function _visibleCompareMonthBtn() {
        return [...document.querySelectorAll('.rnp-compare-month-btn')].find(b => b.getClientRects().length);
    }

    function _placeCompareMonthMenus() {
        document.querySelectorAll('.rnp-compare-month-btn').forEach(el => {
            el.classList.toggle('is-open', _compareMonthMenuOpen);
            el.setAttribute('aria-expanded', _compareMonthMenuOpen ? 'true' : 'false');
        });
        document.querySelectorAll('.rnp-compare-month-menu').forEach(el => el.classList.remove('is-open'));
        const btn = _visibleCompareMonthBtn();
        if (!btn || !_compareMonthMenuOpen) return;
        const menu = btn.parentElement?.querySelector('.rnp-compare-month-menu');
        if (!menu) return;
        const r = btn.getBoundingClientRect();
        menu.classList.add('is-open');
        menu.style.position = 'fixed';
        menu.style.top = `${Math.round(r.bottom + 6)}px`;
        menu.style.right = `${Math.round(Math.max(8, window.innerWidth - r.right))}px`;
        menu.style.left = 'auto';
    }

    function _bindCompareMonthMenu() {
        if (_compareMonthMenuBound) return;
        _compareMonthMenuBound = true;
        document.addEventListener('click', (e) => {
            if (!_compareMonthMenuOpen) return;
            if (e.target.closest?.('.rnp-compare-month-wrap')) return;
            _compareMonthMenuOpen = false;
            _placeCompareMonthMenus();
        });
        window.addEventListener('resize', () => {
            if (!_compareMonthMenuOpen) return;
            _compareMonthMenuOpen = false;
            _placeCompareMonthMenus();
        });
        document.addEventListener('scroll', () => {
            if (!_compareMonthMenuOpen) return;
            _compareMonthMenuOpen = false;
            _placeCompareMonthMenus();
        }, true);
    }

    function toggleCompareMonthMenu(ev) {
        ev?.stopPropagation?.();
        ev?.preventDefault?.();
        _compareMonthMenuOpen = !_compareMonthMenuOpen;
        _bindCompareMonthMenu();
        _placeCompareMonthMenus();
    }

    async function setCompareMonth(val) {
        const key = String(val || '').trim();
        const view = _viewMonthKey();
        _compareMonthKey = (!key || key === view) ? null : key;
        _compareMonthMenuOpen = false;
        try { localStorage.setItem('rnp_compare_month', _compareMonthKey || ''); } catch (e) {}
        _refreshActionBar();
        if (_db && _cab) await _loadRnpData();
        await _renderActiveTable();
    }

    async function togglePrevWeeks() {
        if (_compareMonthKey) await setCompareMonth('');
        else {
            const prev = _compareMonthChoices()[0];
            await setCompareMonth(prev ? prev.key : '');
        }
    }

    function setCompare(nmId) {
        _compareNm = nmId ? Number(nmId) : null;
        if (_activeNm !== SUMMARY_TAB) _renderActiveTable();
    }

    function toggleCompare() {
        if (_compareNm) _compareNm = null;
        else {
            const sel = document.getElementById('rnp-compare-sel');
            _compareNm = sel?.value ? Number(sel.value) : null;
        }
        if (_activeNm !== SUMMARY_TAB) _renderActiveTable();
    }

    function _gallerySlots(art) {
        const saved = art?.manual_data?.photo_gallery;
        if (Array.isArray(saved) && saved.length >= GALLERY_SIZE) {
            return saved.slice(0, GALLERY_SIZE).map((s, i) => ({
                comment: s.comment || '',
                large: i === 2 || !!s.large,
            }));
        }
        return Array.from({ length: GALLERY_SIZE }, (_, i) => ({
            comment: GALLERY_DEFAULT_COMMENTS[i] || '',
            large: i === 2,
        }));
    }

    function _buildPhotoGalleryHTML(art) {
        const slots = _gallerySlots(art);
        const nmId = art.nm_id;
        const activeIdx = STRATEGY_TABS[_strategyTab]?.galleryIdx ?? 0;
        return `<div class="rnp-gallery-scroll">
          ${Array.from({ length: GALLERY_PHOTO_COUNT }, (_, i) => {
            const slot = slots[i] || { comment: GALLERY_DEFAULT_COMMENTS[i] || '', large: i === 2 };
            const cls = (i === 2 || slot.large) ? ' rnp-gallery-item--lg' : '';
            const active = i === activeIdx ? ' rnp-gallery-item--active' : '';
            const comment = (slot.comment || '').replace(/"/g, '&quot;');
            const gray = (i === 2 || slot.large) ? '' : 'filter:grayscale(0.15) contrast(1.05);';
            const img = _imgHtml(art, 'rnp-gallery-img', 'c246x328', gray, i + 1);
            const commentField = i < GALLERY_SIZE
                ? `<input type="text" class="rnp-gallery-comment" value="${comment}" placeholder="комментарий"
                    title="Подпись под фото"
                    onblur="RNP.savePhotoComment(${nmId}, ${i}, this.value)">`
                : `<span class="rnp-gallery-num">#${i + 1}</span>`;
            return `<div class="rnp-gallery-item${cls}${active}" data-photo-idx="${i}">
              <div class="rnp-gallery-photo" title="Открыть фото" onclick="RNP.openPhoto(this)">${img}</div>
              ${commentField}
            </div>`;
          }).join('')}
        </div>`;
    }

    function _buildStrategyBar() {
        return `<div class="rnp-strategy-bar">
          ${STRATEGY_TABS.map((t, i) =>
            `<button type="button" class="rnp-strategy-tab${_strategyTab === i ? ' active' : ''}"
              onclick="RNP.setStrategyTab(${i})">${t.label}</button>`
          ).join('')}
        </div>`;
    }

    function _buildMediaPanel(art) {
        if (_strategyTab === 4 && _galleryCollapsed) return _buildStrategyBar();
        const collapsed = _galleryCollapsed;
        return `<div class="rnp-media-panel${collapsed ? ' is-collapsed' : ''}">
          <div class="rnp-media-panel-head">
            ${_buildStrategyBar()}
            <button type="button" class="rnp-gallery-toggle" onclick="RNP.toggleGalleryPanel()" title="${collapsed ? 'Развернуть фото' : 'Свернуть фото'}">
              ${collapsed ? '▸ Фото' : '▾ Свернуть'}
            </button>
          </div>
          ${collapsed ? '' : `<div class="rnp-gallery-strip">${_buildPhotoGalleryHTML(art)}</div>`}
        </div>`;
    }

    function toggleGalleryPanel() {
        _galleryCollapsed = !_galleryCollapsed;
        try { localStorage.setItem('rnp_gallery_collapsed', _galleryCollapsed ? '1' : '0'); } catch (e) {}
        if (_activeNm !== SUMMARY_TAB) _renderActiveTable();
    }

    function _phoneCollapseHtml(id, title, open, inner) {
        if (!_isPhone()) return inner;
        return `<div class="rnp-collapse${open ? ' is-open' : ''}" data-block="${id}">
          <button type="button" class="rnp-collapse-head" onclick="RNP.togglePhoneBlock('${id}')" aria-expanded="${open ? 'true' : 'false'}">
            <span>${title}</span>
            <svg class="rnp-collapse-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="rnp-collapse-body"><div class="rnp-collapse-inner">${inner}</div></div>
        </div>`;
    }

    function _placeStockPop() {
        document.querySelectorAll('.rnp-collapse[data-block="stock"]').forEach(el => {
            const body = el.querySelector(':scope > .rnp-collapse-body');
            const head = el.querySelector(':scope > .rnp-collapse-head');
            if (!body || !head) return;
            if (!el.classList.contains('is-open')) {
                body.style.top = '';
                body.style.left = '';
                body.style.width = '';
                body.style.maxHeight = '';
                return;
            }
            const r = head.getBoundingClientRect();
            const pad = 8;
            const width = Math.min(720, Math.max(Math.round(r.width), window.innerWidth - pad * 2));
            let left = r.left;
            if (left + width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - pad - width);
            if (left < pad) left = pad;
            const top = Math.min(r.bottom + 4, window.innerHeight - 96);
            body.style.top = `${Math.round(top)}px`;
            body.style.left = `${Math.round(left)}px`;
            body.style.width = `${Math.round(width)}px`;
            body.style.maxHeight = `${Math.max(120, Math.round(window.innerHeight - top - pad))}px`;
        });
    }

    function _bindStockPop() {
        if (_stockPopBound) return;
        _stockPopBound = true;
        const place = () => { if (_phoneStockOpen) _placeStockPop(); };
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && _phoneStockOpen) togglePhoneBlock('stock');
        });
        document.addEventListener('pointerdown', (e) => {
            if (!_phoneStockOpen) return;
            if (e.target.closest('.rnp-collapse[data-block="stock"]')) return;
            togglePhoneBlock('stock');
        });
    }

    function togglePhoneBlock(id) {
        if (id === 'kpi') _phoneKpiOpen = !_phoneKpiOpen;
        else if (id === 'stock') _phoneStockOpen = !_phoneStockOpen;
        else return;
        const open = id === 'kpi' ? _phoneKpiOpen : _phoneStockOpen;
        if (id === 'stock') {
            try { localStorage.setItem('rnp_stock_open', open ? '1' : '0'); } catch (e) {}
            _bindStockPop();
        }
        document.querySelectorAll(`.rnp-collapse[data-block="${id}"]`).forEach((el) => {
            el.classList.toggle('is-open', open);
            el.querySelector('.rnp-collapse-head')?.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        if (id === 'stock') {
            requestAnimationFrame(() => _placeStockPop());
        }
    }

    /** Мини-кнопки копирования у артикула WB/продавца: копируем, показываем короткое уведомление. */
        function _copyToast(text) {
        if (window.NrUi && window.NrUi.toast) window.NrUi.toast('success', text, '', { key: 'copy', duration: 1800 });
    }
    async function _copyMini(text, label, btn) {
        const ok = window.copyTextToClipboard ? await window.copyTextToClipboard(String(text)) : false;
        if (!ok) return;
        if (btn) { btn.classList.add('is-ok'); setTimeout(() => btn.classList.remove('is-ok'), 900); }
        _copyToast(`${label} скопирован`);
    }
    function copyNmId(nmId, btn) { _copyMini(nmId, 'Артикул WB', btn); }
    function copySellerArticle(text, btn) { _copyMini(text, 'Артикул продавца', btn); }
    // ─── Метрики шапки артикула: литраж, остаток в литрах, хранение в день, логистика за шт ───
    // Считаем от габаритов карточки WB (rnp_articles.dim_*_cm) и тарифа WB (функция wb-tariffs, в сомах).
    // Тариф берём из кэша браузера (6 часов), свежий подтягиваем в фоне и подставляем без перерисовки шапки.
    let _tariff = null;
    let _tariffAsked = false;
    const _TARIFF_KEY = 'nr_wb_tariff_v1';
    function _tariffInit() {
        if (_tariffAsked) return;
        _tariffAsked = true;
        let fresh = false;
        try {
            const c = JSON.parse(localStorage.getItem(_TARIFF_KEY) || 'null');
            if (c && c.body && c.body.ok) { _tariff = c.body; fresh = Date.now() - c.at < 6 * 3600e3; }
        } catch (_) {}
        if (fresh || !_db || !_db.functions) return;
        _db.functions.invoke('wb-tariffs', { body: {} }).then(r => {
            const b = r && r.data;
            if (!b || !b.ok) return;
            _tariff = b;
            try { localStorage.setItem(_TARIFF_KEY, JSON.stringify({ at: Date.now(), body: b })); } catch (_) {}
            _mxRefresh();
        }).catch(() => {});
    }

    function _mxCells(art, factLogistics) {
        const M = window.NrRnpMetrics;
        if (!M) return [];
        const wh = _stockTotals(_stockCache[art.nm_id] || {}).wh;
        const v = M.forArticle(art, wh, _tariff);
        const fact = Number(factLogistics) > 0 ? ` По факту за период: ${M.fmt(Number(factLogistics), 0)} сом.` : '';
        const noDims = v.litres == null ? ' Нет габаритов в карточке WB.' : '';
        return [
            { key: 'lit', label: 'Литраж', val: M.fmt(v.litres), unit: 'л', title: 'Длина × ширина × высота карточки WB, литров на штуку.' + noDims },
            { key: 'stk', label: 'Остаток', val: M.fmt(v.litresStock, 0), unit: 'л', title: 'Литраж штуки × «В стоке».' + noDims },
            { key: 'day', label: 'Хранение', val: M.fmt(v.storageDay, 0), unit: 'сом/день', title: 'Тариф хранения WB за литр в день × литраж остатка.' + (v.storageUnit != null ? ` На штуку ${M.fmt(v.storageUnit, 2)} сом в день.` : '') },
            { key: 'log', label: 'Логистика', val: M.fmt(v.logistics, 0), unit: 'сом/шт', title: 'Тариф WB на доставку по литражу карточки.' + fact }
        ];
    }

    function _mxHtml(art, factLogistics) {
        _tariffInit();
        const cells = _mxCells(art, factLogistics);
        if (!cells.length) return '';
        return `<div class="rnp-mx" data-nm="${art.nm_id}" data-fact="${Number(factLogistics) || 0}">` + cells.map(c =>
            `<div class="rnp-mx-c" title="${c.title}"><i>${c.label}</i><b data-mx="${c.key}">${c.val}<small>${c.unit}</small></b></div>`).join('') + '</div>';
    }

    // Подставляет свежие значения (пришёл тариф или остатки) в уже нарисованные шапки, не трогая остальное.
    function _mxRefresh() {
        document.querySelectorAll('.rnp-mx[data-nm]').forEach(el => {
            const art = _articles.find(a => String(a.nm_id) === el.dataset.nm);
            if (!art) return;
            _mxCells(art, el.dataset.fact).forEach(c => {
                const b = el.querySelector('[data-mx="' + c.key + '"]');
                if (b) { const h = c.val + '<small>' + c.unit + '</small>'; if (b.innerHTML !== h) b.innerHTML = h; }
            });
        });
    }

    function _copyMiniBtn(fn, arg, title) {
        const argJs = typeof arg === 'number' ? arg : `'${String(arg).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
        return `<button type="button" class="rnp-copy-mini" title="${title}" aria-label="${title}" onclick="event.stopPropagation();RNP.${fn}(${argJs},this)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15V5h10"></path></svg>
          </button>`;
    }

    function _collectKpiView(art, rawData, cal) {
        const kpi = _periodSummary(art, rawData, cal);
        const er = 1; // суммы уже в сомах
        const toTransferSom = Math.round((kpi.to_transfer || 0) * er);
        const costTotal = Math.round((kpi.sales_count || 0) * (art.cost_price || 0));
        const roiCls = (kpi.roi_pct || 0) >= 100 ? 'pos' : '';
        const marginCls = (kpi.margin_pct || 0) >= 15 ? 'pos' : ((kpi.margin_pct || 0) < 5 ? 'neg' : '');
        const profitCls = (kpi.profit || 0) >= 0 ? 'pos' : 'neg';
        const planCls = (kpi.plan_orders_pct || 0) >= 100 ? 'pos' : ((kpi.plan_orders_pct || 0) < 80 ? 'neg' : '');
        const syncSt = _syncStatus(art.nm_id);
        const moneySom = _articleMoneySom(kpi, er);
        // Целые доллары: «71,566» при русском формате читалось как 71 тысяча, хотя это 71 доллар 57 центов.
        const moneyUsd = moneySom > 0 ? Math.round(moneySom / (_settings.usdRate || 87.5)).toLocaleString('ru') : '0';
        const seller = _sellerArticle(art).replace(/"/g, '&quot;');
        const photoHtml = _isPhone()
            ? ''
            : `<div class="rnp-gs-photo" title="Открыть фото" onclick="RNP.openPhoto(this)">${_imgHtml(art, 'rnp-gs-photo-img', 'c516x688')}</div>`;
        return { kpi, toTransferSom, costTotal, roiCls, marginCls, profitCls, planCls, syncSt, moneySom, moneyUsd, seller, photoHtml };
    }

    function _kpiGridHTML(v) {
        return `<div class="rnp-kpi-grid rnp-kpi-grid--gs">
                <div class="rnp-kpi"><span>Рентабельность</span><b class="${v.roiCls}">${_fmtKpi(v.kpi.roi_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>К перечислению</span><b>${v.toTransferSom.toLocaleString('ru')}</b></div>
                <div class="rnp-kpi"><span>ДРР %</span><b>${_fmtKpi(v.kpi.drr_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>Показы РК</span><b>${_fmtKpi(v.kpi.ad_impressions, 'int')}</b></div>
                <div class="rnp-kpi"><span>Клики РК</span><b>${_fmtKpi(v.kpi.ad_clicks, 'int')}</b></div>
                <div class="rnp-kpi"><span>Расход РК</span><b>${_fmtKpi(v.kpi.ad_spend, 'som')}</b></div>
                <div class="rnp-kpi"><span>Маржа %</span><b class="${v.marginCls}">${_fmtKpi(v.kpi.margin_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>Прибыль</span><b class="${v.profitCls}">${_fmtKpi(v.kpi.profit, 'som')}</b></div>
                <div class="rnp-kpi"><span>План заказ %</span><b class="${v.planCls}">${_fmtKpi(v.kpi.plan_orders_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>CTR %</span><b>${_fmtKpi(v.kpi.ctr_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>Переходов</span><b>${_fmtKpi(v.kpi.clicks, 'int')}</b></div>
                <div class="rnp-kpi"><span>Логистика ед</span><b>${_fmtKpi(v.kpi.logistics_per_unit, 'som')}</b></div>
                <div class="rnp-kpi"><span>Выкуп %</span><b>${_fmtKpi(v.kpi.buyout_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>CRO %</span><b>${_fmtKpi(v.kpi.cro_pct, 'pct')}</b></div>
                <div class="rnp-kpi"><span>Пр. Себес</span><b>${v.costTotal.toLocaleString('ru')}</b></div>
              </div>`;
    }

    function _buildInfoBlockHTML(art, rawData, cal) {
        const v = _collectKpiView(art, rawData, cal);
        return `<div class="rnp-layout-info">
            ${v.photoHtml}
            <div class="rnp-layout-info-meta">
              <div class="rnp-gs-name" title="${v.seller}">${_syncDot(v.syncSt.level)} ${v.seller}${_copyMiniBtn('copySellerArticle', v.seller, 'Скопировать артикул продавца')}</div>
              <div class="rnp-gs-nmid">${_nmIdHtml(art)}${Number(art.nm_id) >= 8e9 ? '' : _copyMiniBtn('copyNmId', art.nm_id, 'Скопировать артикул WB')}</div>
              ${_mxHtml(art, v.kpi.logistics_per_unit)}
            </div>
          </div>`;
    }

    /** Номер артикула в шапке: у WB ссылка на карточку; у Ozon номера карточки на сайте у группы размеров нет, показываем артикул продавца. */
    function _nmIdHtml(art) {
        if (Number(art.nm_id) >= 8e9) return `<span class="rnp-gs-lbl">артикул Ozon</span><b>${_ghEsc(art.name || '')}</b>`;
        return `<span class="rnp-gs-lbl">артикул WB</span><a class="rnp-wb-link" href="https://www.wildberries.ru/catalog/${art.nm_id}/detail.aspx" target="_blank" rel="noopener" title="Открыть товар на WB (как видит покупатель)"><b>${art.nm_id}</b> ↗</a>`;
    }

    function _buildKpiTopHTML(art, stockBySize, rawData, cal) {
        const v = _collectKpiView(art, rawData, cal);
        return `<div class="rnp-kpi-block${_strategyTab === 4 ? ' rnp-kpi-block--sizes-focus' : ''}">
          <div class="rnp-kpi-top${_isPhone() ? ' rnp-kpi-top--nophoto' : ''}">
            ${v.photoHtml}
            <div class="rnp-gs-name" title="${v.seller}">${_syncDot(v.syncSt.level)} ${v.seller}${_copyMiniBtn('copySellerArticle', v.seller, 'Скопировать артикул продавца')}</div>
            <div class="rnp-gs-nmid">${_nmIdHtml(art)}${Number(art.nm_id) >= 8e9 ? '' : _copyMiniBtn('copyNmId', art.nm_id, 'Скопировать артикул WB')}</div>
            ${_mxHtml(art, v.kpi.logistics_per_unit)}
            <div class="rnp-gs-kpis">${_phoneCollapseHtml('kpi', 'Показатели', _phoneKpiOpen, _kpiGridHTML(v))}
            </div>
          </div>
        </div>`;
    }

    // Телефон: ответственный и статус в одну строку; цена ▲▼ одним блоком слева, рядом «Заметки».
    function _buildPhoneMetaHtml(art) {
        const md = art.manual_data || {};
        const responsible = (md.responsible || '').replace(/"/g, '&quot;');
        const status = md.status || '';
        const statusOptions = `<option value=""${!status ? ' selected' : ''}>Статус —</option>` +
            PRODUCT_STATUSES.map(s => `<option value="${s}"${s === status ? ' selected' : ''}>${s}</option>`).join('');
        const hasNotes = Object.values(_notesCache[art.nm_id] || {}).some(n => n && (n.text || n.image));
        const on = _notesVisible ? ' is-on active' : '';
        return `<div class="rnp-ph2-meta">
          <div class="rnp-ph2-row">
            <input class="rnp-meta-input" value="${responsible}" placeholder="Ответственный" onblur="RNP.saveMeta(${art.nm_id},'responsible',this.value)">
            <select class="rnp-meta-select" onchange="RNP.saveMeta(${art.nm_id},'status',this.value)">${statusOptions}</select>
          </div>
          <div class="rnp-ph2-row">
            <div class="rnp-ph2-price"><span>Цена</span>
              <button type="button" class="rnp-price-btn up" title="Поднять цену на WB" onclick="RNP.openPrice(${art.nm_id},1)">▲</button>
              <button type="button" class="rnp-price-btn dn" title="Снизить цену на WB" onclick="RNP.openPrice(${art.nm_id},-1)">▼</button>
            </div>
            <button type="button" class="rnp-head-notes-btn${on}" onclick="RNP.toggleNotes(!RNP.notesVisible())">${_noteSvg()}<span>Заметки${hasNotes ? ' •' : ''}</span></button>
          </div>
        </div>`;
    }

    function _phoneToolTilesHtml() {
        const editOn = _editMode ? ' is-on active' : '';
        return `<div class="rnp-ph2-tools">
          <button type="button" class="rnp-ph2-tile" onclick="RNP.openSettings()">${_settingsGearSvg()}<span>Настройки</span></button>
          <button type="button" class="rnp-ph2-tile rnp-ph2-edit${editOn}" onclick="RNP.toggleEditMode()">${_editSvg()}<span>Правка</span></button>
        </div>`;
    }

    // Телефон: шапка артикула свёрнута в одну строку (миниатюра, название, остатки, мини-галерея, стрелка).
    // По нажатию раскрывается панель: все фото, ответственный, статус, цена ▲▼, заметки, остатки.
    let _phoneHeadOpen = false;
    function _buildPhoneHeroHTML(art, stockBySize, cal) {
        const slides = cal
            ? _buildMarqueeHTML(art, cal)
            : `<button type="button" class="rnp-phone-hero-banner" title="Открыть фото" onclick="RNP.openPhoto(this)" aria-label="Фото товара">
            ${_imgHtml(art, 'rnp-phone-hero-img', 'c516x688')}
          </button>`;
        const name = String(_sellerArticle(art) || art.nm_id).replace(/</g, '&lt;');
        const status = String((art.manual_data || {}).status || '').replace(/</g, '&lt;');
        const stockN = _schemeWhTotals(stockBySize).total;
        const mini = [2, 3, 4].map(i => _imgHtml(art, 'rnp-ph2-mini', 'c246x328', '', i)).join('');
        return `<div class="rnp-phone-hero product-card-mobile-layout rnp-ph2${_phoneHeadOpen ? ' is-open' : ''}">
          <div class="rnp-ph2-bar" role="button" tabindex="0" onclick="RNP.togglePhoneHead()">
            ${_imgHtml(art, 'rnp-ph2-thumb', 'c246x328')}
            <div class="rnp-ph2-name"><b>${name}</b><span>Остатки ${stockN}${status ? ' · ' + status : ''}</span></div>
            <div class="rnp-ph2-minis">${mini}</div>
            <span class="rnp-ph2-chev" aria-hidden="true">▾</span>
          </div>
          <div class="rnp-ph2-panel">
            <div class="rnp-phone-hero-slides">${slides}</div>
            ${_phoneToolTilesHtml()}
            ${_buildPhoneMetaHtml(art)}
            ${_phoneCollapseHtml('stock', _stockCollapseTitle(stockBySize), _phoneStockOpen, `<div class="rnp-phone-hero-donut" data-nm="${art.nm_id}">${_buildStockDonutHTML(stockBySize)}</div>`)}
          </div>
        </div>`;
    }

    function togglePhoneHead() {
        _phoneHeadOpen = !_phoneHeadOpen;
        document.querySelectorAll('.rnp-ph2').forEach(el => el.classList.toggle('is-open', _phoneHeadOpen));
        if (_phoneHeadOpen) requestAnimationFrame(() => { try { _syncMarqueeFill(document.getElementById('rnp-sheet-body') || document); } catch (e) {} });
    }

    function _buildKpiPanelHTML(art, stockBySize, rawData, cal) {
        if (_isPhone()) return _buildPhoneHeroHTML(art, stockBySize, cal);
        return _buildKpiTopHTML(art, stockBySize, rawData, cal);
    }

    function _buildTopPanelHTML(art, stockBySize, rawData, cal) {
        return _buildKpiPanelHTML(art, stockBySize, rawData, cal);
    }
    async function _loadDailyData(nmId) {
        if (_dataCache[nmId]) return _dataCache[nmId];
        const cal = _buildCalendar();
        const allDates = _calAllDates(cal);
        if (!allDates.length) return {};
        const cab0 = _cab;
        try {
            const data = await _fetchAllRows('rnp_daily_data', [
                { op: 'eq', column: 'cabinet_id', value: cab0 },
                { op: 'eq', column: 'nm_id', value: nmId },
                { op: 'gte', column: 'date', value: allDates[0] },
                { op: 'lte', column: 'date', value: allDates[allDates.length - 1] },
            ]);
            if (cab0 !== _cab) return {};
            const map = {};
            (data || []).forEach(r => { map[r.date] = r; });
            _dataCache[nmId] = map;
            return map;
        } catch(e) { console.warn('[RNP] load daily:', e.message); return {}; }
    }

    async function _loadAllDailyData(nmIds) {
        const cal = _buildCalendar();
        const allDates = _calAllDates(cal);
        if (!allDates.length || !nmIds.length) return;
        const snapReq = _loadRequestId();
        const snapCab = _cab;
        const idSet = new Set(nmIds.map(Number));
        try {
            const data = await _fetchAllRows('rnp_daily_data', [
                { op: 'eq', column: 'cabinet_id', value: _cab },
                { op: 'gte', column: 'date', value: allDates[0] },
                { op: 'lte', column: 'date', value: allDates[allDates.length - 1] },
            ]);
            if (_isStaleLoad(snapReq, snapCab)) return;
            nmIds.forEach(id => { _dataCache[id] = {}; });
            (data || []).forEach(r => {
                if (!idSet.has(Number(r.nm_id))) return;
                if (!_dataCache[r.nm_id]) _dataCache[r.nm_id] = {};
                _dataCache[r.nm_id][r.date] = r;
            });
        } catch(e) { console.warn('[RNP] load all daily:', e.message); }
    }

    function _invalidateCache(nmId) {
        if (nmId) delete _dataCache[nmId];
        else { _dataCache = {}; _rangeDone.clear(); }
    }

    async function _syncToday(nmId) {
        if (_mp() !== 'wb') return;
        const today = _wbTodayStr();
        try {
            const { data: ex } = await _db.from('rnp_daily_data').select('updated_at, orders_count, basket_count, funnel_order_conv, funnel_orders')
                .eq('cabinet_id', _cab).eq('nm_id', nmId).eq('date', today).maybeSingle();
            if (ex?.updated_at && Number(ex.orders_count || 0) > 0) {
                const hrs = (Date.now() - new Date(ex.updated_at)) / 3600000;
                if (hrs < 2) return;
            }
            const funnelKeep = ex?.funnel_orders != null ? Number(ex.funnel_orders) : _funnelImpliedOrders(ex);
            // Aggregated row from SQL — no raw wb_orders on the client.
            const snapReq = _loadRequestId();
            const snapCab = _cab;
            const daily = await _fetchOrdersDaily(today, today, snapCab, snapReq);
            if (!daily?.length) return;
            const agg = daily.find(r => Number(r.nm_id) === Number(nmId));
            if (!agg) return;

            const stocks = await _fetchAllRows('wb_stocks', [
                { op: 'eq', column: 'cabinet_id', value: _cab },
                { op: 'eq', column: 'nm_id', value: nmId },
            ]);

            const stockWh = (stocks || []).reduce((s, st) => s + (st.quantity || st.quantity_full || st.quantityFull || 0), 0);
            const stockTr = (stocks || []).reduce((s, st) => s + (st.in_way_to_client || st.inWayToClient || 0), 0) +
                            (stocks || []).reduce((s, st) => s + (st.in_way_from_client || st.inWayFromClient || 0), 0);
            const count = funnelKeep != null ? funnelKeep : Number(agg.orders_count || 0);
            const sum = Number(agg.orders_sum || 0);

            const row = {
                cabinet_id: _cab, nm_id: nmId, date: today,
                orders_count: count, orders_sum: sum,
                avg_check: count > 0 ? sum / count : 0,
                stock_warehouse: stockWh, stock_transit: stockTr,
                stock_total: stockWh + stockTr,
                updated_at: new Date().toISOString(),
            };
            await _db.from('rnp_daily_data').upsert(row, { onConflict: 'cabinet_id,nm_id,date' });
        } catch(e) { console.warn('[RNP] sync today:', e.message); }
    }

    function _buildRow(nmId, date, orders, stocks) {
        const todayOrders = orders.filter(o => {
            // support both direct column and nested data JSONB
            const d = (o.order_date || o.date || (o.data && o.data.date) || '').split('T')[0];
            return d === date;
        });
        // Filtering here MUST match every other order-count aggregator in this
        // file (_buildRnpMetrics, _populateDataCacheFromOrders,
        // _aggregateOrdersToDaily) and the edge function's
        // syncRnpDailyFromOrders — all of them exclude only `is_return`.
        // This function used to ALSO exclude `data.isCancel`, which made it
        // the only aggregator with stricter filtering, silently undercounting
        // "заказы" vs every other code path (and vs WB's own Воронка продаж,
        // which counts an order as "заказано" the moment it's placed — a
        // later cancellation doesn't retroactively remove it from that count,
        // it only prevents it from ever becoming a sale). Keep this aligned
        // with is_return-only filtering everywhere.
        const active = todayOrders.filter(o => !o.is_return);
        const ordersCount = active.length;
        // Поля priceWithDiscount у WB нет — это был вечный fallback в ноль.
        // Цена со скидкой продавца называется priceWithDisc.
        const ordersSum = active.reduce((s, o) => s + (o.price || (o.data && o.data.priceWithDisc) || 0), 0);
        const avgCheck = ordersCount > 0 ? ordersSum / ordersCount : 0;

        // wb_stocks columns vary — support multiple schemas
        const stockWh = stocks.reduce((s, st) => s + (st.quantity || st.quantity_full || st.quantityFull || 0), 0);
        const stockTr = stocks.reduce((s, st) => s + (st.in_way_to_client || st.inWayToClient || 0), 0) +
                        stocks.reduce((s, st) => s + (st.in_way_from_client || st.inWayFromClient || 0), 0);

        return {
            cabinet_id: _cab, nm_id: nmId, date,
            orders_count: ordersCount, orders_sum: ordersSum, avg_check: avgCheck,
            stock_warehouse: stockWh, stock_transit: stockTr,
            stock_total: stockWh + stockTr,
            updated_at: new Date().toISOString()
        };
    }

    // ─── CLIENT METRICS (wb_orders + wb_stocks) ───────────────────────────────
    function _emptyArticle(nm) {
        return {
            nmId: nm, name: '', article: '', stock: 0, inWayTo: 0, inWayFrom: 0,
            ordersCount: 0, ordersSum: 0, returns: 0,
            salesCount: 0, salesSum: 0, avgPrice: 0, turnoverDays: null,
        };
    }

    function _rnpMetricSettings() {
        const opts = _settingsOptions?.() || {};
        return {
            taxRate: Number(opts.taxRate) > 0 ? Number(opts.taxRate) : 0,
            buyoutRate: Number(_settings.buyoutRate) > 0 ? Number(_settings.buyoutRate) : 0.65,
            periodDays: Math.max(1, Number(_settings.calcPeriod) || 30),
        };
    }

    function _buildRnpMetricsFromDaily(dailyRows, allStocks, settings, articles) {
        const cfg = settings || _rnpMetricSettings();
        const days = cfg.periodDays || 30;
        const byNm = new Map();

        for (const s of (allStocks || [])) {
            const nm = String(s.nm_id);
            if (!nm || nm === 'null') continue;
            if (!byNm.has(nm)) byNm.set(nm, _emptyArticle(nm));
            const a = byNm.get(nm);
            a.stock += Number(s.quantity || 0);
            a.inWayTo += Number(s.in_way_to_client || 0);
            a.inWayFrom += Number(s.in_way_from_client || 0);
        }

        for (const row of (dailyRows || [])) {
            const nm = String(row.nm_id);
            if (!nm || nm === 'null') continue;
            if (!byNm.has(nm)) byNm.set(nm, _emptyArticle(nm));
            const a = byNm.get(nm);
            a.returns += Number(row.returns_count || 0);
            a.ordersCount += Number(row.orders_count || 0);
            a.ordersSum += Number(row.orders_sum || 0);
            const art = (articles || []).find(x => String(x.nm_id) === nm);
            if (art) {
                if (!a.name) a.name = String(art.name || '').trim();
                if (!a.article) a.article = String(art.manual_data?.seller_article || '').trim();
            }
        }

        for (const a of byNm.values()) {
            a.avgPrice = a.ordersCount > 0 ? Math.round(a.ordersSum / a.ordersCount) : 0;
            const perDay = a.ordersCount / days;
            a.turnoverDays = perDay > 0 ? Math.round(a.stock / perDay) : null;
        }
        return byNm;
    }

    function _buildRnpMetrics(allOrders, allStocks, settings) {
        const cfg = settings || _rnpMetricSettings();
        const days = cfg.periodDays || 30;
        const byNm = new Map();

        for (const s of (allStocks || [])) {
            const nm = String(s.nm_id);
            if (!nm || nm === 'null') continue;
            if (!byNm.has(nm)) byNm.set(nm, _emptyArticle(nm));
            const a = byNm.get(nm);
            a.stock += Number(s.quantity || 0);
            a.inWayTo += Number(s.in_way_to_client || 0);
            a.inWayFrom += Number(s.in_way_from_client || 0);
        }

        for (const o of (allOrders || [])) {
            const nm = String(o.nm_id);
            if (!nm || nm === 'null') continue;
            if (!byNm.has(nm)) byNm.set(nm, _emptyArticle(nm));
            const a = byNm.get(nm);
            if (o.is_return) { a.returns++; continue; }
            a.ordersCount++;
            a.ordersSum += Number(o.price || 0);
            const d = o.data || {};
            if (!a.name) a.name = String(d.subject || d.supplierArticle || '').trim();
            if (!a.article && d.supplierArticle) a.article = String(d.supplierArticle);
        }

        for (const a of byNm.values()) {
            a.avgPrice = a.ordersCount > 0 ? Math.round(a.ordersSum / a.ordersCount) : 0;
            const perDay = a.ordersCount / days;
            a.turnoverDays = perDay > 0 ? Math.round(a.stock / perDay) : null;
        }
        return byNm;
    }

    // Цены из заказов (до скидки, скидка, со скидкой, с СПП) хранятся отдельно: строки rnp_daily_data подменяют дневную запись целиком.
    let _priceDaily = {};
    function _overlayPriceDaily(dailyRows, nmIds) {
        const idSet = new Set((nmIds || []).map(Number));
        _priceDaily = {};
        for (const row of (dailyRows || [])) {
            const nm = Number(row.nm_id);
            if (!idSet.has(nm)) continue;
            const date = String(row.order_date || '').split('T')[0];
            if (!date) continue;
            (_priceDaily[nm] = _priceDaily[nm] || {})[date] = {
                price_base: Number(row.price_base || 0), price_disc: Number(row.price_disc || 0),
                price_spp: Number(row.price_spp || 0), disc_pct: Number(row.disc_pct || 0),
            };
        }
    }

    function _populateDataCacheFromDaily(dailyRows, nmIds, cal, settings) {
        const dateSet = new Set(_calAllDates(cal));
        const idSet = new Set((nmIds || []).map(Number));
        const today = _wbTodayStr();

        (nmIds || []).forEach(id => { _dataCache[id] = _dataCache[id] || {}; });

        for (const row of (dailyRows || [])) {
            const nm = Number(row.nm_id);
            if (!idSet.has(nm)) continue;
            const date = String(row.order_date || '').split('T')[0];
            if (!date || !dateSet.has(date)) continue;
            const count = Number(row.orders_count || 0);
            const sum = Number(row.orders_sum || 0);
            _dataCache[nm][date] = {
                cabinet_id: _cab,
                nm_id: nm,
                date,
                orders_count: count,
                orders_sum: sum,
                returns_count: Number(row.returns_count || 0),
                sales_count: 0,
                sales_sum: 0,
                avg_check: count > 0 ? sum / count : 0,
                spp_pct: Number(row.spp_pct || 0),
                price_base: Number(row.price_base || 0),
                price_disc: Number(row.price_disc || 0),
                price_spp: Number(row.price_spp || 0),
                disc_pct: Number(row.disc_pct || 0),
                buyout_pct: 0,
                to_transfer: 0,
                updated_at: new Date().toISOString(),
            };
        }

        idSet.forEach(nm => {
            const m = _metricsCache.get(String(nm));
            if (!m) return;
            const anchor = dateSet.has(today) ? today : [...dateSet].sort().pop();
            if (!anchor) return;
            const existing = _dataCache[nm]?.[anchor] || {
                cabinet_id: _cab, nm_id: nm, date: anchor, updated_at: new Date().toISOString(),
            };
            existing.stock_warehouse = m.stock;
            existing.stock_transit = m.inWayTo + m.inWayFrom;
            existing.stock_total = m.stock + m.inWayTo + m.inWayFrom;
            if (!_dataCache[nm]) _dataCache[nm] = {};
            _dataCache[nm][anchor] = existing;
        });
    }

    function _populateDataCacheFromOrders(orders, nmIds, cal, settings) {
        const dateSet = new Set(_calAllDates(cal));
        const idSet = new Set((nmIds || []).map(Number));
        const today = _wbTodayStr();

        (nmIds || []).forEach(id => { _dataCache[id] = _dataCache[id] || {}; });

        const buckets = {};
        (orders || []).forEach(o => {
            const nm = Number(o.nm_id);
            if (!idSet.has(nm)) return;
            const date = (o.order_date || '').split('T')[0];
            if (!date || !dateSet.has(date)) return;
            const key = `${nm}:${date}`;
            if (!buckets[key]) buckets[key] = { count: 0, sum: 0, returns: 0 };
            if (o.is_return) { buckets[key].returns++; return; }
            buckets[key].count++;
            buckets[key].sum += Number(o.price || 0);
        });

        Object.entries(buckets).forEach(([key, b]) => {
            const [nmStr, date] = key.split(':');
            _dataCache[nmStr][date] = {
                cabinet_id: _cab,
                nm_id: Number(nmStr),
                date,
                orders_count: b.count,
                orders_sum: b.sum,
                returns_count: b.returns,
                sales_count: 0,
                sales_sum: 0,
                avg_check: b.count > 0 ? b.sum / b.count : 0,
                buyout_pct: 0,
                to_transfer: 0,
                updated_at: new Date().toISOString(),
            };
        });

        // Текущие остатки на последний день периода
        idSet.forEach(nm => {
            const m = _metricsCache.get(String(nm));
            if (!m) return;
            const anchor = dateSet.has(today) ? today : [...dateSet].sort().pop();
            if (!anchor) return;
            const row = _dataCache[nm]?.[anchor] || {
                cabinet_id: _cab, nm_id: nm, date: anchor, updated_at: new Date().toISOString(),
            };
            row.stock_warehouse = m.stock;
            row.stock_transit = m.inWayTo + m.inWayFrom;
            row.stock_total = m.stock + m.inWayTo + m.inWayFrom;
            if (!_dataCache[nm]) _dataCache[nm] = {};
            _dataCache[nm][anchor] = row;
        });
    }

    function _applyStocksToCache(allStocks, nmIds) {
        const idSet = new Set((nmIds || []).map(Number));
        (nmIds || []).forEach(id => { _stockCache[id] = {}; });
        (allStocks || []).forEach(s => {
            const nm = s.nm_id;
            if (!idSet.has(Number(nm))) return;
            if (!_stockCache[nm]) _stockCache[nm] = {};
            const size = _normSize(s.tech_size || s.techSize || s.size || '');
            if (size === '—') return;
            if (!_stockCache[nm][size]) _stockCache[nm][size] = _emptySizeBucket();
            _accumSize(_stockCache[nm][size], s);
        });
    }

    // Заказы и продажи со склада продавца (FBS) по дням — для розовой секции в ячейке.
    async function _mergeFbsSplit(nmIds, cal) {
        const allDates = _calAllDates(cal);
        if (!allDates.length || !nmIds.length) return;
        const idSet = new Set(nmIds.map(Number));
        const cab0 = _cab;
        try {
            // Все независимые запросы уходят одной пачкой (раньше шли по очереди, по кругу туда-обратно).
            const FT = (typeof window !== 'undefined' && window.FfTerms) || null;
            const lastDate = allDates[allDates.length - 1];
            const [splitRes, setRes, rateRes, termRes, fbsStocks, fbsOrders] = await Promise.all([
                _mp() === 'ozon' ? Promise.resolve({ data: [] }) : _rpcAll('rnp_fbs_split', { p_cabinet: _cab, p_from: allDates[0], p_to: lastDate }),
                _db.from('ff_settings').select('rnp_show_ff').eq('cabinet_id', _cab).maybeSingle(),
                _db.from('exchange_rates').select('date,rate').eq('pair', 'RUB_KGS').order('date', { ascending: false }).range(0, 120),
                FT ? _db.from('ff_terms').select('ff_name,kind,value,daily_cap,fx_rate,date_from,date_to').eq('cabinet_id', _cab).range(0, 999) : null,
                FT ? _fetchAllRows('wb_stocks', [{ op: 'eq', column: 'cabinet_id', value: _cab }, { op: 'eq', column: 'stock_scheme', value: 'fbs' }]) : null,
                FT ? _fetchAllRows('fbs_orders', [
                    { op: 'eq', column: 'cabinet_id', value: _cab },
                    { op: 'gte', column: 'order_date', value: FT.addDays(allDates[0], -1) },
                    { op: 'lte', column: 'order_date', value: lastDate },
                ]) : null,
            ]);
            const { data, error } = splitRes;
            if (error) throw error;
            // Сбой тарифов, курса или настройки это не «расходов ФФ нет»: прибыль вышла бы завышенной. Остаются прежние цифры.
            for (const r of [setRes, rateRes, termRes]) if (_dashFailed(r)) throw r.error;
            if (cab0 !== _cab) return;
            // Стоимость отправки FBS и хранение FBS в финотчёте WB не отдаёт: тарифы КАЖДОГО ФФ вносят в «Товары → FBS» (ff_terms, по периодам)
            // Пока ползунок «Показывать в РНП» в разделе ФФ выключен, расходы ФФ в РНП не считаются совсем.
            const showFf = !!(setRes && setRes.data && setRes.data.rnp_show_ff === true);
            const prevShow = _ffShow; _ffShow = showFf;
            if (prevShow !== showFf) { try { _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null; } catch (e) { /* кэш колонок сам обновится */ } }
            let includeShip = showFf, includeStorage = showFf;
            let idx = {}, shares = {}, dailyQty = {}, rubRates = {};
            ((rateRes && rateRes.data) || []).forEach(x => { rubRates[x.date] = Number(x.rate); });
            if (FT && (includeShip || includeStorage)) {
                try {
                    const tr = termRes || { error: true };
                    idx = FT.index(tr.error ? [] : (tr.data || []));
                    const per = {};
                    (fbsStocks || []).forEach(x => {
                        const q = Number(x.quantity) || 0, nm = Number(x.nm_id);
                        if (q > 0 && nm && x.warehouse_name) (per[nm] = per[nm] || {})[x.warehouse_name] = ((per[nm] || {})[x.warehouse_name] || 0) + q;
                    });
                    Object.keys(per).forEach(nm => {
                        const tot = Object.values(per[nm]).reduce((a2, v) => a2 + v, 0);
                        shares[nm] = Object.keys(per[nm]).map(k => ({ k, w: per[nm][k] / tot }));
                    });
                    if (includeStorage && Object.keys(idx).some(k => k.endsWith('|storage'))) {
                        const ds = await _fetchAllRows('goods_daily_stocks', [
                            { op: 'eq', column: 'cabinet_id', value: _cab },
                            { op: 'gte', column: 'date', value: allDates[0] },
                            { op: 'lte', column: 'date', value: lastDate },
                        ]);
                        (ds || []).forEach(x => { (dailyQty[x.date] = dailyQty[x.date] || {})[Number(x.nm_id)] = Number(x.fbs) || 0; });
                    }
                } catch (e) { console.warn('[RNP] ff terms:', e.message); }
            }
            // Точный ФФ заказа — из fbs_orders (склад, на который WB отдал заказ); если за день данных нет — по доле остатка.
            let oidx = null;
            if (FT && includeShip && fbsOrders) {
                try { oidx = FT.ordersIndex(fbsOrders); } catch (e) { oidx = null; }
            }
            const shipPrice = (nm, d) => {
                if (!FT) return 0;
                const sh = (oidx && oidx.days[d] && FT.distFor(oidx, nm, d)) || shares[nm];
                return FT.shipFor(idx, (sh || []).filter(x => x.k !== 'none'), d, rubRates) || 0;
            };
            // Хранение: на день остаток ФФ × его ставка, но не больше его суточного лимита; на товар — по доле его остатка.
            const stoCache = {};
            const storageOf = (nm, d) => {
                if (!FT) return 0;
                let day = stoCache[d];
                if (!day) {
                    const qty = {};
                    Object.keys(dailyQty[d] || {}).forEach(n => { (shares[n] || []).forEach(x => { qty[x.k] = (qty[x.k] || 0) + dailyQty[d][n] * x.w; }); });
                    const f = {};
                    Object.keys(qty).forEach(k => {
                        const t = FT.at(idx, k, 'storage', d);
                        if (!t) { f[k] = null; return; }
                        const raw = qty[k] * Number(t.value);
                        f[k] = { rate: Number(t.value) * FT.fxFor(t, rubRates, d), factor: t.daily_cap != null && raw > Number(t.daily_cap) ? Number(t.daily_cap) / raw : 1 };
                    });
                    day = stoCache[d] = f;
                }
                const q = (dailyQty[d] || {})[nm] || 0;
                if (!q) return 0;
                return (shares[nm] || []).reduce((a2, x) => { const t = day[x.k]; return t ? a2 + q * x.w * t.rate * t.factor : a2; }, 0);
            };
            const apply = (row, nm, o, d) => {
                const p = { ship: includeShip ? shipPrice(nm, d) : 0 };
                const cost = o * p.ship;
                row.ff_ship = cost; // отдельной строкой «Фулфилмент», в «Логистику» не вшиваем
                row.fbs_ship_cost = cost;
                row.fbs_ship_missing = includeShip && o > 0 && !p.ship ? o : 0;
            };
            const seen = new Set();
            (data || []).forEach(r => {
                if (!idSet.has(Number(r.nm_id))) return;
                const row = _dataCache[r.nm_id]?.[r.d];
                if (!row) return;
                row.orders_fbs = Number(r.orders_fbs || 0);
                row.sales_fbs = Number(r.sales_fbs || 0);
                apply(row, Number(r.nm_id), row.orders_fbs, r.d);
                seen.add(`${r.nm_id}:${r.d}`);
            });
            const today = cal?.todayStr || _wbTodayStr();
            idSet.forEach(nm => {
                allDates.forEach(d => {
                    const row = _dataCache[nm]?.[d];
                    if (!row || d > today) return;
                    if (!seen.has(`${nm}:${d}`)) apply(row, nm, 0, d);
                    const c = includeStorage ? storageOf(nm, d) : 0;
                    row.ff_storage = c;
                    row.fbs_storage_cost = c;
                });
            });
        } catch (e) { console.warn('[RNP] fbs split:', e.message); }
    }

    // Поля, которые вливаются в строку артикула отдельными ответами (финотчёт, логистика, ФФ): дозагрузка строк их не стирает
    const LATE_KEYS = ['acquiring_sum', 'compensation_sum', 'comm_base', 'comm_true', 'acceptance_sum', 'log_sale', 'log_cancel_to', 'log_cancel_from', 'log_return', 'log_other',
        'ff_ship', 'fbs_ship_cost', 'fbs_ship_missing', 'orders_fbs', 'sales_fbs', 'ff_storage', 'fbs_storage_cost', 'pen_dims', 'pen_accept', 'pen_sub', 'pen_cancel', 'pen_pvz', 'pen_supply', 'pen_other'];
    const PEN_KEYS = ['pen_dims', 'pen_accept', 'pen_sub', 'pen_cancel', 'pen_pvz', 'pen_supply', 'pen_other'];
    // Функция базы со строками «артикул × день»: ответ обрезается на 1000 строк, поэтому читаем период кусками.
    // Раньше за 28 дней у кабинета с 50+ артикулами последние дни оставались без эквайринга, комиссии и разбивки логистики.
    // Запрос, начатый заранее (_warmMerges), второй раз не уходит: слияние забирает готовый ответ.
    const _rpcEarly = new Map();
    function _rpcAll(name, args) {
        const key = name + JSON.stringify(args), early = _rpcEarly.get(key);
        if (early) { _rpcEarly.delete(key); return early; }
        return _rpcAllNow(name, args);
    }
    /** Финансы, логистика по причинам и FBS уходят вместе с заказами, а не ждут друг друга: на смене периода это половина ожидания. */
    function _warmMerges(nmIds, from, to) {
        _rpcEarly.clear();
        if (_mp() === 'ozon' || !nmIds.length) return;
        const args = { p_cabinet: _cab, p_from: from, p_to: to };
        [['rnp_fbs_split', args], ['rnp_fin_by_nm', { ...args, p_nm_ids: nmIds.map(Number) }], ['rnp_log_split_by_nm', { ...args, p_nm_ids: nmIds.map(Number) }]]
            .forEach(([n, a]) => _rpcEarly.set(n + JSON.stringify(a), _rpcAllNow(n, a)));
    }
    function _rpcAllNow(name, args) {
        const make = (a, b) => _db.rpc(name, { ...args, p_from: a, p_to: b });
        return Promise.resolve(window.NrSnap && window.NrSnap.byDays ? window.NrSnap.byDays(make, args.p_from, args.p_to, ['d', 'nm_id']) : make(args.p_from, args.p_to)).catch(error => ({ data: null, error }));
    }

    // Логистика по причинам (финотчёт WB) по артикулам и дням: раскрытие строки «Логистика» у отдельного артикула.
    async function _mergeLogSplit(nmIds, cal) {
        if (_mp() === 'ozon' || !nmIds.length) return;
        const allDates = _calAllDates(cal);
        if (!allDates.length) return;
        const cab0 = _cab, idSet = new Set(nmIds.map(Number));
        try {
            const args = { p_cabinet: cab0, p_from: allDates[0], p_to: allDates[allDates.length - 1], p_nm_ids: nmIds.map(Number) };
            const finP = _rpcAll('rnp_fin_by_nm', args); // оба запроса сразу, а не по очереди
            const { data, error } = await _rpcAll('rnp_log_split_by_nm', args);
            if (error) throw error;
            if (cab0 !== _cab) return;
            try {
                const { data: fz, error: fzErr } = await finP;
                if (fzErr) throw fzErr;
                if (cab0 !== _cab) return;
                idSet.forEach(nm => allDates.forEach(d => { const row = _dataCache[nm] && _dataCache[nm][d]; if (row) { row.acquiring_sum = 0; row.compensation_sum = 0; row.comm_base = 0; row.comm_true = 0; row.acceptance_sum = 0; PEN_KEYS.forEach(k => { row[k] = 0; }); } }));
                (fz || []).forEach(r => {
                    const row = _dataCache[r.nm_id] && _dataCache[r.nm_id][String(r.d).split('T')[0]];
                    if (row) { row.acquiring_sum = Number(r.acquiring) || 0; row.compensation_sum = Number(r.compensation) || 0; row.comm_base = Number(r.comm_base) || 0; row.comm_true = Number(r.comm_true) || 0; row.acceptance_sum = Number(r.acceptance) || 0; PEN_KEYS.forEach(k => { row[k] = Number(r[k]) || 0; }); }
                });
            } catch (e) { console.warn('[RNP] rnp_fin_by_nm:', e.message || e); }
            if (cab0 !== _cab) return;
            idSet.forEach(nm => allDates.forEach(d => { const row = _dataCache[nm] && _dataCache[nm][d]; if (row) { row.log_sale = 0; row.log_cancel_to = 0; row.log_cancel_from = 0; row.log_return = 0; row.log_other = 0; } }));
            (data || []).forEach(r => {
                const row = _dataCache[r.nm_id] && _dataCache[r.nm_id][String(r.d).split('T')[0]];
                if (!row) return;
                ['log_sale', 'log_cancel_to', 'log_cancel_from', 'log_return', 'log_other'].forEach(k => { row[k] = Number(r[k]) || 0; });
            });
        } catch (e) { console.warn('[RNP] rnp_log_split_by_nm:', e.message || e); }
    }

    async function _mergeFinanceDailyFromDb(nmIds, cal) {
        const allDates = _calAllDates(cal);
        if (!allDates.length || !nmIds.length) return;
        const idSet = new Set(nmIds.map(Number));
        const cab0 = _cab; // ответ мог прийти уже после смены кабинета: чужие строки в кэш нового кабинета не пускаем
        try {
            const data = await _fetchAllRows('rnp_daily_data', [
                { op: 'eq', column: 'cabinet_id', value: cab0 },
                { op: 'gte', column: 'date', value: allDates[0] },
                { op: 'lte', column: 'date', value: allDates[allDates.length - 1] },
            ]);
            if (cab0 !== _cab) return;
            (data || []).forEach(r => {
                if (!idSet.has(Number(r.nm_id))) return;
                if (!_dataCache[r.nm_id]) _dataCache[r.nm_id] = {};
                const client = _dataCache[r.nm_id][r.date] || {};
                const keep = (key) => {
                    const c = Number(client[key] || 0);
                    const s = Number(r[key] || 0);
                    return c > s ? c : s;
                };
                const funnelOrders = _funnelDayOrders({
                    orderCount: client.funnel_orders ?? r.funnel_orders,
                    basket_count: Number(client.basket_count || r.basket_count || 0),
                    funnel_order_conv: Number(client.funnel_order_conv || r.funnel_order_conv || 0),
                    cartCount: Number(client.cartCount || r.cartCount || 0),
                    cartToOrderConversion: Number(client.cartToOrderConversion || r.cartToOrderConversion || 0),
                });
                const late = {};
                LATE_KEYS.forEach((k) => { if (client[k] && !r[k]) late[k] = client[k]; });
                _dataCache[r.nm_id][r.date] = {
                    ...r,
                    ...late,
                    orders_count: funnelOrders != null ? funnelOrders : keep('orders_count'),
                    orders_sum: keep('orders_sum'),
                    // Продажи / реализация / к перечислению — только финотчёт.
                    stock_warehouse: client.stock_warehouse ?? r.stock_warehouse,
                    stock_transit: client.stock_transit ?? r.stock_transit,
                    stock_total: client.stock_total ?? r.stock_total,
                    ad_impressions: keep('ad_impressions'),
                    ad_clicks: keep('ad_clicks'),
                    ad_spend: keep('ad_spend'),
                    ad_orders: keep('ad_orders'),
                    ad_revenue: keep('ad_revenue'),
                    ad_basket: keep('ad_basket'),
                    ad_ctr: keep('ad_ctr'),
                    ad_cpc: keep('ad_cpc'),
                    ad_cro: keep('ad_cro'),
                };
            });
        } catch (e) { console.warn('[RNP] merge finance daily:', e.message); }
    }

    // advertising-sync пишет РК в advertising_daily_stats (кампания × день),
    // с разбивкой по nmId в data.apps[].nms[]. РНП раньше это не читал —
    // ячейки «Показы с рк / Клики РК» оставались пустыми, пока не нажмут
    // refresh на каждом артикуле.
    function _adNmId(n) {
        return Number(n?.nmId ?? n?.nmID ?? n?.nm_id ?? n?.id ?? 0) || 0;
    }

    function _adList(v) {
        if (Array.isArray(v)) return v;
        if (v && typeof v === 'object') return [v];
        return [];
    }

    function _adNmsFromDay(day) {
        const out = [];
        if (!day || typeof day !== 'object') return out;
        out.push(..._adList(day.nm), ..._adList(day.nms), ..._adList(day.nmIds));
        (day.apps || []).forEach(app => {
            if (!app) return;
            out.push(..._adList(app.nm), ..._adList(app.nms), ..._adList(app.nmIds));
        });
        return out;
    }

    function _ensureCacheDay(nm, date) {
        const id = Number(nm);
        if (!_dataCache[id]) _dataCache[id] = {};
        if (!_dataCache[id][date]) {
            _dataCache[id][date] = {
                cabinet_id: _cab, nm_id: id, date,
                orders_count: 0, orders_sum: 0, sales_count: 0, sales_sum: 0,
                impressions: 0, clicks: 0, basket_count: 0,
                ad_impressions: 0, ad_clicks: 0, ad_spend: 0, ad_orders: 0, ad_basket: 0,
                updated_at: new Date().toISOString(),
            };
        }
        return _dataCache[id][date];
    }

    function _applyAdBucket(row, d) {
        if (!(d.imp || d.cl || d.spend || d.orders || d.basket)) return;
        row.ad_impressions = d.imp;
        row.ad_clicks = d.cl;
        row.ad_spend = d.spend;
        row.ad_orders = d.orders;
        row.ad_basket = d.basket;
        row.ad_revenue = d.rev || 0;
        row.ad_ctr = d.imp > 0 ? d.cl / d.imp * 100 : 0;
        row.ad_cpc = d.cl > 0 ? d.spend / d.cl : 0;
        row.ad_cro = d.cl > 0 ? d.orders / d.cl * 100 : 0;
    }

    function _fillLiveZeros(row) {
        const keys = ['orders_count', 'orders_sum', 'sales_count', 'sales_sum',
            'impressions', 'clicks', 'basket_count',
            'ad_impressions', 'ad_clicks', 'ad_spend', 'ad_orders', 'ad_basket', 'ad_revenue'];
        keys.forEach(k => {
            if (row[k] == null || row[k] === '') row[k] = 0;
        });
        return row;
    }

    // Показы РК по артикулам, которых нет среди активных в РНП: в «Общем РНП» их доля не видна,
    // и сумма выходит меньше, чем в кабинете WB. Считаем при полной загрузке и показываем строку-предупреждение.
    let _adOutside = null;

    let _adOutsideSig = '';

    // Предупреждение живёт в колокольчике (не мешает таблице) и не повторяется, пока ничего не изменилось.
    function _updateAdOutsideNotice() {
        const o = _adOutside;
        document.getElementById('rnp-ad-warning')?.remove(); // прежняя строка над таблицей
        if (!o || !(o.views > 0 || o.spend > 0)) { _adOutsideSig = ''; return; }
        const list = [...o.nms].slice(0, 5).join(', ') + (o.nms.size > 5 ? ` и ещё ${o.nms.size - 5}` : '');
        const sig = `${_cab}|${[...o.nms].sort().join(',')}`;
        if (sig === _adOutsideSig) return;
        _adOutsideSig = sig;
        window.NrNotify?.push({
            title: 'Показы РК по артикулам вне РНП',
            detail: `${o.nms.size} шт, показов ${Math.round(o.views).toLocaleString('ru')}, расход ${Math.round(o.spend).toLocaleString('ru')}. ` +
                `В «Общем РНП» они не учтены, сумма будет меньше, чем в кабинете WB. Артикулы: ${list}. Включите их в настройках РНП.`,
            key: `rnp-ad-outside-${_cab}`,
        });
    }

    /** Статистика кампаний за период, недели целиком (пн–вс): по ним делится недельное списание рекламы. Запрос один на всех. */
    function _adRows(allDates) {
        return _fetchAllRows('advertising_daily_stats', [
            { op: 'eq', column: 'cabinet_id', value: _cab },
            { op: 'gte', column: 'stat_date', value: _monday(allDates[0]) },
            { op: 'lte', column: 'stat_date', value: _rngAdd(_monday(allDates[allDates.length - 1]), 6) },
        ], 'campaign_id,stat_date,views,clicks,spend,orders,atbs,data');
    }

    async function _mergeAdStatsFromDb(nmIds, cal, opts) {
        const allDates = _calAllDates(cal);
        if (!allDates.length || !nmIds.length || !_cab) return 0;
        const idSet = new Set(nmIds.map(Number));
        const cab0 = _cab;
        let rows = [];
        try {
            rows = await _adRows(allDates);
        } catch (e) {
            console.warn('[RNP] advertising_daily_stats:', e.message);
            return 0;
        }
        if (cab0 !== _cab) return 0;
        const byNmDate = {};
        const outside = { views: 0, spend: 0, nms: new Set() };
        (rows || []).forEach(row => {
            const date = String(row.stat_date || '').split('T')[0];
            if (!date || date < allDates[0] || date > allDates[allDates.length - 1]) return; // края недели нужны только для долей списания
            const nms = _adNmsFromDay(row.data);
            nms.forEach(n => {
                const nm = _adNmId(n);
                if (nm && !idSet.has(nm) && opts?.trackOutside) {
                    const v = Number(n.views || n.view || 0), sp = Number(n.sum || n.spend || 0);
                    if (v > 0 || sp > 0) { outside.views += v; outside.spend += sp; outside.nms.add(nm); }
                }
                if (!nm || !idSet.has(nm)) return;
                const key = `${nm}:${date}`;
                if (!byNmDate[key]) byNmDate[key] = { imp: 0, cl: 0, spend: 0, orders: 0, basket: 0, rev: 0 };
                byNmDate[key].imp += Number(n.views || n.view || 0);
                byNmDate[key].cl += Number(n.clicks || n.click || 0);
                byNmDate[key].spend += Number(n.sum || n.spend || 0);
                byNmDate[key].orders += Number(n.orders || 0);
                byNmDate[key].basket += Number(n.atbs || n.atbsCount || 0);
                byNmDate[key].rev += Number(n.sum_price || 0);
            });
        });
        Object.entries(byNmDate).forEach(([key, d]) => {
            const [nmStr, date] = key.split(':');
            const row = _ensureCacheDay(nmStr, date);
            _applyAdBucket(row, d);
            _fillLiveZeros(row);
        });
        if (opts?.trackOutside) {
            _adOutside = outside;
            _updateAdOutsideNotice();
        }
        if (Object.keys(byNmDate).length) {
            console.info('[RNP] ads from advertising_daily_stats:', Object.keys(byNmDate).length, 'nm-days');
        }
        return Object.keys(byNmDate).length;
    }

    function _seedTodayLiveZeros(nmIds, cal) {
        const today = cal?.todayStr || _wbTodayStr();
        if (!_calAllDates(cal).includes(today)) return;
        (nmIds || []).forEach(nm => _fillLiveZeros(_ensureCacheDay(nm, today)));
    }

    function _visibleLiveTotals(active, cal) {
        const kpi = _cabinetPeriodSummary(active, cal) || {};
        return {
            orders: Number(kpi.orders_count || 0),
            adImp: Number(kpi.ad_impressions || 0),
            adClicks: Number(kpi.ad_clicks || 0),
            impressions: Number(kpi.impressions || 0),
        };
    }

    // Дешёвая подпись данных: если дозагрузка ничего не изменила, второй полный рендер таблицы не нужен.
    function _dataSig(nmIds) {
        let h = 0, n = 0;
        for (const nm of nmIds) {
            const rows = _dataCache[nm];
            if (!rows) continue;
            for (const d in rows) {
                const r = rows[d];
                n++;
                for (const k in r) {
                    const v = r[k];
                    if (typeof v === 'number') h = (h * 31 + (v * 100 | 0) + k.length) | 0;
                    else if (v != null && typeof v !== 'object') h = (h * 31 + String(v).length) | 0;
                }
            }
        }
        return n + ':' + h;
    }

    async function _hydrateFunnelAfterPaint(snapCab, renderId) {
        if (!_callProxy || !_cab) return;
        const nmIds = _cabArticles().filter(a => a.is_active).map(a => Number(a.nm_id)).filter(n => n > 0);
        if (!nmIds.length) return;
        const today = _wbTodayStr();
        const weekAgo = _wbAddDays(today, -6);
        const missing = nmIds.filter(nmId => {
            const rows = Object.values(_dataCache[nmId] || {});
            const inWindow = rows.filter(r => r && r.date >= weekAgo && r.date <= today);
            const hasFunnel = inWindow.some(r =>
                Number(r.impressions || 0) > 0 || Number(r.clicks || 0) > 0);
            const olderHasOrders = inWindow.some(r =>
                r.date < _wbAddDays(today, -1) && Number(r.orders_count || 0) > 0);
            const recentHole = [today, _wbAddDays(today, -1)].some(d => {
                const r = _dataCache[nmId]?.[d];
                return olderHasOrders && (!r || Number(r.orders_count || 0) === 0);
            });
            const funnelLag = inWindow.some(r => {
                const implied = r.funnel_orders != null ? Number(r.funnel_orders) : _funnelImpliedOrders(r);
                return implied != null && implied !== Number(r.orders_count || 0);
            });
            return !hasFunnel || recentHole || funnelLag;
        });
        const sigIds = missing.slice();
        const focus0 = Number(_activeNm);
        if (focus0 > 0 && sigIds.indexOf(focus0) < 0) sigIds.push(focus0);
        const sigBefore = _dataSig(sigIds);
        if (missing.length) {
            try {
                await _syncFunnelHistory(missing);
            } catch (e) {
                console.warn('[RNP] funnel hydrate:', e.message);
            }
            if (_cab !== snapCab || renderId !== _mainRenderGen) return;
            await _mergeFinanceDailyFromDb(missing, _buildCalendar());
            if (_cab !== snapCab || renderId !== _mainRenderGen) return;
            await _mergeAdStatsFromDb(missing, _buildCalendar());
            if (_cab !== snapCab || renderId !== _mainRenderGen) return;
            await _mergeLogSplit(missing, _buildCalendar());
        }
        if (_cab !== snapCab || renderId !== _mainRenderGen) return;
        const focus = Number(_activeNm);
        if (focus > 0) await _loadDailyData(focus);
        if (_cab !== snapCab || renderId !== _mainRenderGen) return;
        if (_dataSig(sigIds) === sigBefore) return;
        _cabinetColsCacheKey = '';
        _cabinetColsCacheVal = null;
        if (document.getElementById('rnp-sheet-body')) await _renderActiveTable();
    }

    // ─── Курс валют (exchange_rates) ─────────────────────────────────────────
    async function _loadExchangeRates(dateFrom, dateTo) {
        if (!_db) return;
        try {
            const from = new Date(dateFrom); from.setDate(from.getDate() - 45);
            const { data, error } = await _db.from('exchange_rates')
                .select('date, rate, source')
                .eq('pair', 'RUB_KGS')
                .gte('date', from.toISOString().split('T')[0])
                .lte('date', dateTo)
                .order('date', { ascending: true });
            if (error) throw error;
            const next = {};
            (data || []).forEach(r => { next[r.date] = { rate: Number(r.rate), source: r.source }; });
            _rateCache = next;
            _rateDatesSorted = Object.keys(next).sort();
        } catch (e) { console.warn('[RNP] exchange_rates:', e.message); }
    }

    /** Курс на дату. Приоритет:
     *  1) ручной курс из exchange_rates (последний зафиксированный ≤ даты) —
     *     как в Excel: вписали и он действует, пока не поменяли;
     *  2) курс дня из отчёта WB, если он там есть (wb_rate строки);
     *  3) статичный курс кабинета из настроек;
     *  4) справочный (НБКР) — только если больше ничего нет. */
    function _rateFor(date, row) {
        // Финотчёт WB, реклама и воронка у наших кабинетов уже в сомах (currency_name = KGS), конвертации нет.
        return 1;
    }

    function _rateForLegacy(date, row) {
        if (date && _rateDatesSorted.length) {
            let manual = null;
            for (const d of _rateDatesSorted) {
                if (d > date) break;
                if (_rateCache[d].source === 'manual' && _rateCache[d].rate > 0) manual = _rateCache[d].rate;
            }
            if (manual) return manual;
        }
        const wb = Number(row?.wb_rate || 0);
        if (wb > 0.5 && wb < 200) return wb;
        if (_settings.exchangeRate > 0) return _settings.exchangeRate;
        const rc = date ? _rateCache[date] : null;
        if (rc && rc.rate > 0) return rc.rate;
        return 0;
    }

    function _rateSourceFor(date) {
        if (date && _rateCache[date]) return _rateCache[date].source;
        return null;
    }

    function _latestNbkr() {
        let best = null;
        for (const d of _rateDatesSorted) {
            const row = _rateCache[d];
            if (row && row.source === 'nbkr' && row.rate > 0) best = { date: d, rate: row.rate };
        }
        return best;
    }

    function _rateSourceLabel(date, row) {
        if (date && _rateDatesSorted.length) {
            let manual = null;
            for (const d of _rateDatesSorted) {
                if (d > date) break;
                if (_rateCache[d].source === 'manual' && _rateCache[d].rate > 0) manual = d;
            }
            if (manual) return 'вручную';
        }
        const wb = Number(row?.wb_rate || 0);
        if (wb > 0.5 && wb < 200) return 'отчёт WB';
        if (_settings.exchangeRate > 0) return 'настройки';
        const rc = date ? _rateCache[date] : null;
        if (rc && rc.source === 'nbkr') return 'НБКР';
        if (rc && rc.rate > 0) return rc.source;
        return '';
    }

    /** Задача 3: loads all raw plan rows for the cabinet from `rnp_plans`
     *  (populated by the "Планирование" tab and/or RNP's own day-cell edits)
     *  into _planCache, keyed by nm_id -> plan_date -> row. */
    async function _loadPlans(dateFrom, dateTo) {
        const snapReq = _loadRequestId();
        const snapCab = _cab;
        if (!_cab || !_db) return;
        const filters = [{ op: 'eq', column: 'cabinet_id', value: _cab }];
        // Период по вчера или позже: добираем и план на две недели вперёд (_planAheadCols)
        const today = _wbTodayStr();
        if (dateTo && dateTo >= _wbAddDays(today, -1) && dateTo < _wbAddDays(today, PLAN_AHEAD)) dateTo = _wbAddDays(today, PLAN_AHEAD);
        if (dateFrom) filters.push({ op: 'gte', column: 'plan_date', value: dateFrom });
        if (dateTo) filters.push({ op: 'lte', column: 'plan_date', value: dateTo });
        const rows = await _fetchAllRows('rnp_plans', filters);
        if (_isStaleLoad(snapReq, snapCab)) return;
        const next = {};
        (rows || []).forEach(r => {
            if (!next[r.nm_id]) next[r.nm_id] = {};
            next[r.nm_id][r.plan_date] = r;
        });
        _planCache = next;
        _hasPlanAhead = (rows || []).some(r => r.plan_date >= today && (Number(r.planned_orders) > 0 || Number(r.planned_sales) > 0));
    }

    /** «План вперёд» (владелец, 27 декабря 2026): дни от сегодня на две недели вперёд колонками после «ИТОГ».
     *  Фактов в них нет, поэтому заполнены только строки плана; в «ИТОГ», средние и прибыль эти дни не входят. */
    const PLAN_AHEAD = 14;
    let _hasPlanAhead = false;
    function _planAheadCols(cal) {
        const last = cal && cal.mode === 'week' && !(cal.weeks || []).length && cal.days.length ? (cal._allDays || cal.days).slice(-1)[0].date : '';
        const today = _wbTodayStr();
        if (!_hasPlanAhead || !last || last < _wbAddDays(today, -1)) return [];
        return Array.from({ length: PLAN_AHEAD }, (_, i) => _wbAddDays(today, i)).filter(d => d > last).map(d => ({
            type: 'day', date: d, colKey: d, dates: [d], data: null, isFuture: true,
            label: `${d.slice(8)}.${d.slice(5, 7)}`, dow: new Date(d + 'T12:00:00Z').toLocaleString('ru', { weekday: 'short', timeZone: 'UTC' }),
        }));
    }
    /** Кнопка у названия месяца: сразу к дням плана (при 28 днях они за правым краем), «ИТОГ» остаётся слева от них. */
    function goPlanAhead(btn) {
        const table = btn.closest('table'), th = table && table.querySelector('.rnp-th-ahead');
        let box = table && table.parentElement;
        while (box && box !== document.body && !(box.scrollWidth > box.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(box).overflowX))) box = box.parentElement;
        if (!th || !box) return;
        const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        box.scrollTo({ left: box.scrollLeft + th.getBoundingClientRect().right - box.getBoundingClientRect().right + 8, behavior: still ? 'auto' : 'smooth' });
    }
    /** ПК: лист открывается справа, чтобы были видны последние дни, «ИТОГ» и план вперёд. Один раз на период и площадку:
     *  дальше прокруткой управляет человек, фоновые обновления её не трогают.
     *  Телефон: у «ИТОГ» стоит последний прошедший день, план вперёд правее (владелец, 28 декабря 2026). */
    let _aheadShown = '';
    function _openAtPlan(body) {
        const phone = _isPhone(), tot = phone && body.querySelector('th.rnp-period-total-th');
        const th = phone ? tot && [...body.querySelectorAll('th.rnp-th-date:not(.rnp-th-future)')].filter(h => !h.classList.contains('rnp-period-total-th')).pop() : body.querySelector('.rnp-th-ahead');
        const key = th ? [_cab, _mp(), _extRange && _extRange.from, _extRange && _extRange.to].concat(phone ? [_activeNm, _activeGroup] : []).join('|') : '';
        if (!th || key === _aheadShown) return;
        let box = th.closest('table').parentElement;
        while (box && box !== document.body && !(box.scrollWidth > box.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(box).overflowX))) box = box.parentElement;
        if (!box || box === document.body) return;
        _aheadShown = key;
        // _preserveRnpScroll два кадра подряд возвращает прежнюю прокрутку: ставим свою сразу после неё в тех же кадрах
        const go = () => { box.scrollLeft = phone ? box.scrollLeft + th.getBoundingClientRect().right - tot.getBoundingClientRect().left : box.scrollWidth; };
        go(); requestAnimationFrame(() => { go(); requestAnimationFrame(go); });
    }
    /** Дописывает дни плана в колонки и в шапку: одна функция на «Общий» и на артикул. */
    function _withPlanAhead(cols, cal, on) {
        const list = on ? _planAheadCols(cal) : [];
        return {
            cols: cols.concat(list), cal: list.length ? { ...cal, _ahead: list.length } : cal,
            btn: list.length ? '<button type="button" class="rnp-ahead-btn" onclick="RNP.goPlanAhead(this)">План вперёд <span aria-hidden="true">→</span></button>' : '',
            month: list.length ? `<th class="rnp-th-month rnp-th-ahead" colspan="${list.length}">План вперёд</th>` : '',
            dates: list.map(d => `<th class="rnp-th-date rnp-day-col rnp-th-future">${d.label}</th>`).join(''),
            dow: list.map(d => `<th class="rnp-th-dow rnp-day-col">${d.dow}</th>`).join(''),
        };
    }

    /** Лист план/факт: недели Excel начинаются с понедельника до 1-го (31.08)
     *  и заканчиваются воскресеньем после конца месяца (04.10). Календарь РНП
     *  держит только дни месяца — добираем края в кэш, не затирая остальное. */
    async function _mergePlanFactRange(dateFrom, dateTo) {
        if (!_cab || !_db || !dateFrom || !dateTo) return;
        const snapCab = _cab;
        const [dailyRows, planRows] = await Promise.all([
            _fetchAllRows('rnp_daily_data', [
                { op: 'eq', column: 'cabinet_id', value: _cab },
                { op: 'gte', column: 'date', value: dateFrom },
                { op: 'lte', column: 'date', value: dateTo },
            ]),
            _fetchAllRows('rnp_plans', [
                { op: 'eq', column: 'cabinet_id', value: _cab },
                { op: 'gte', column: 'plan_date', value: dateFrom },
                { op: 'lte', column: 'plan_date', value: dateTo },
            ]),
        ]);
        if (snapCab !== _cab) return;
        (dailyRows || []).forEach((r) => {
            if (!_dataCache[r.nm_id]) _dataCache[r.nm_id] = {};
            _dataCache[r.nm_id][r.date] = r;
        });
        (planRows || []).forEach((r) => {
            if (!_planCache[r.nm_id]) _planCache[r.nm_id] = {};
            _planCache[r.nm_id][r.plan_date] = { ...(_planCache[r.nm_id][r.plan_date] || {}), ...r };
        });
    }

    /** Пока данные приходят частями, «Общий» рисуется одним куском (иначе в середину расчёта попала бы половина финансов и мелькнула бы неполная сумма) */
    let _loading = 0;
    async function _loadRnpData(opts) { _loading++; try { return await _loadRnpDataImpl(opts); } finally { _loading--; } }
    async function _loadRnpDataImpl(opts) {
        const snapReq = _loadRequestId();
        const snapCab = _cab;
        if (!_cab || !_db) return false;
        // Период сменили, пока шла эта загрузка: её ответ уже не нужен и не должен затереть данные новой загрузки
        const snapRange = _extRange ? _extRange.from + '|' + _extRange.to : '';
        const _isStaleLoad2 = (rq, cb) => _isStaleLoad(rq, cb) || (_extRange ? _extRange.from + '|' + _extRange.to : '') !== snapRange;

        const active = _articles.filter(a => a.is_active);
        const nmIds = active.map(a => a.nm_id);
        const cal = _buildCalendar();
        const allDates = _calAllDates(cal);
        const today = _wbTodayStr();
        const dateFrom = allDates[0] || '2026-01-01';
        const dateTo = allDates[allDates.length - 1] || today;

        // Большие выборки для слияния финансов и рекламы стартуем сразу: пока грузятся заказы/планы/остатки,
        // они уже качаются (те же запросы потом берутся из памяти, а не идут заново).
        const _preDates = [{ op: 'eq', column: 'cabinet_id', value: _cab }];
        if (allDates.length) {
            _fetchAllRows('rnp_daily_data', [
                ..._preDates,
                { op: 'gte', column: 'date', value: allDates[0] },
                { op: 'lte', column: 'date', value: allDates[allDates.length - 1] },
            ]).catch(() => {});
            _adRows(allDates).catch(() => {});
            _warmMerges(nmIds, allDates[0], allDates[allDates.length - 1]);
        }

        // Планы, заказы и остатки — независимые запросы; раньше шли по очереди
        // и на большом кабинете не укладывались в таймаут.
        // «Как фото»: прошлые заказы и остатки из памяти устройства рисуем сразу, свежие подставятся следом.
        const _coreKey = 'nr_rnp_core_v1_' + _cab + '_' + _mp() + '_' + dateFrom + '_' + dateTo;
        const _applyCore = (dRows, stk) => {
            const st = _rnpMetricSettings();
            st.periodDays = cal.days?.length || cal.months?.[0]?.dates?.length || st.periodDays;
            _metricsCache = _buildRnpMetricsFromDaily(dRows, stk, st, _articles);
            _populateDataCacheFromDaily(dRows, nmIds, cal, st);
            _applyStocksToCache(stk, nmIds);
        };
        try {
            const c = JSON.parse(localStorage.getItem(_coreKey) || 'null');
            if (c && Array.isArray(c.d) && c.d.length && Array.isArray(c.s) && !_isStaleLoad2(snapReq, snapCab)) {
                _applyCore(c.d, c.s);
                if (opts && opts.onCore) opts.onCore();
            }
        } catch (e) { /* битый снимок: грузим как обычно */ }
        const [, dailyRows, , stocksRaw] = await Promise.all([
            _loadPlans(dateFrom, dateTo),
            _fetchOrdersDaily(dateFrom, dateTo, snapCab, snapReq),
            _loadExchangeRates(dateFrom, dateTo),
            // Остатки от периода не зависят: при смене даты берём те, что уже есть (до 90 с), а не качаем заново.
            (async () => {
                const sk = _cab + '|' + _mp();
                if (_stocksMemo && _stocksMemo.k === sk && Date.now() - _stocksMemo.at < 90000) return _stocksMemo.rows;
                const rows = await _fetchAllRows('wb_stocks', [
                    { op: 'eq', column: 'cabinet_id', value: _cab },
                ], 'nm_id, tech_size, quantity, in_way_to_client, in_way_from_client, warehouse_name, stock_scheme');
                if (Array.isArray(rows)) _stocksMemo = { k: sk, at: Date.now(), rows };
                return rows;
            })(),
        ]);
        const stocks = Array.isArray(stocksRaw) ? stocksRaw : [];
        if (dailyRows === null) return false;
        if (_isStaleLoad2(snapReq, snapCab)) return false;

        const settings = _rnpMetricSettings();
        settings.periodDays = cal.days?.length || cal.months?.[0]?.dates?.length || settings.periodDays;
        _metricsCache = _buildRnpMetricsFromDaily(dailyRows, stocks, settings, _articles);
        _populateDataCacheFromDaily(dailyRows, nmIds, cal, settings);
        _applyStocksToCache(stocks, nmIds);
        if (Array.isArray(dailyRows) && dailyRows.length) {
            try {
                {
                    const ks = [];
                    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k !== _coreKey && k.indexOf('nr_rnp_core_v1_') === 0) { let at = 0; try { at = (JSON.parse(localStorage.getItem(k)) || {}).at || 0; } catch (_) { /* битый */ } ks.push([k, at]); } }
                    ks.sort((a, b) => b[1] - a[1]).slice(5).forEach((x) => localStorage.removeItem(x[0]));
                }
                localStorage.setItem(_coreKey, JSON.stringify({ d: dailyRows, s: stocks, at: Date.now() }));
            } catch (e) { /* места нет: без снимка */ }
        }
        if (opts && opts.onCore) opts.onCore();
        _prefetchWarm(dateFrom, dateTo);
        _loadSupply().catch(e => console.warn('[RNP] supply:', e.message));
        // Итоги кабинета и шапка «Общего» пишут в свои переменные, кэш по дням не трогают —
        // грузим их параллельно со слиянием финансов/рекламы/FBS (которое идёт по порядку).
        const totalsP = Promise.all([_loadCabinetTotals(cal), _loadGeneralHead(cal)]).catch(e => console.warn('[RNP] totals:', e.message || e));
        await _mergeFinanceDailyFromDb(nmIds, cal);
        if (_isStaleLoad2(snapReq, snapCab)) { await totalsP; return false; }
        await _mergeAdStatsFromDb(nmIds, cal, { trackOutside: true });
        await _mergeFbsSplit(nmIds, cal);
        await _mergeLogSplit(nmIds, cal);
        await totalsP;
        _overlayPriceDaily(dailyRows, nmIds);
        _seedTodayLiveZeros(nmIds, cal);
        if (_isStaleLoad2(snapReq, snapCab)) return false;
        _rangeSave(cal);

        window._rnpLastLoadedAt = Date.now(); _rnpGotFull = true;
        _cabinetColsCacheKey = '';
        _cabinetColsCacheVal = null;
        _updateRnpFreshness({ notify: true });
        console.info('[RNP] loaded', dailyRows.length, 'daily rows,', stocks.length, 'stocks,', _metricsCache.size, 'articles');
        return true;
    }

    const RNP_LOAD_TIMEOUT_MS = 45000;
    async function _loadRnpDataTimed(opts) {
        const snapReq = _loadRequestId();
        const snapCab = _cab;
        const result = await Promise.race([
            _loadRnpData(opts),
            new Promise((_, rej) => setTimeout(
                () => rej(new Error('Таймаут загрузки данных РНП (45 с). Нажмите «Повторить».')),
                RNP_LOAD_TIMEOUT_MS,
            )),
        ]);
        if (_isStaleLoad(snapReq, snapCab)) return false;
        return result;
    }

    // Сбой связи или занятая база: человеку это не ошибка, пробуем ещё раз сами (каркас и прежние цифры остаются на экране).
    const _isTempErr = (e) => /statement timeout|canceling statement|Load failed|Failed to fetch|NetworkError|fetch failed|Таймаут|connection|\b5\d\d\b/i.test(String((e && e.message) || e || ''));
    async function _loadRnpRetry(opts) {
        const snapReq = _loadRequestId(), snapCab = _cab;
        for (let i = 0; ; i++) {
            try { return await _loadRnpDataTimed(opts); } catch (e) {
                if (i >= (/Таймаут/.test(e.message) ? 1 : 2) || !_isTempErr(e) || _isStaleLoad(snapReq, snapCab)) throw e;
                console.warn('[RNP] повтор загрузки ' + (i + 1) + ':', e.message || e);
                await new Promise((r) => setTimeout(r, i ? 5000 : 1500));
                if (_isStaleLoad(snapReq, snapCab)) return false;
            }
        }
    }

    function _updateRnpFreshness(opts) {
        const el = document.getElementById('rnp-freshness');
        if (el) el.textContent = '';
        if (!opts?.notify || !window._rnpLastLoadedAt) return;
        const active = _rnpVisibleArticles();
        const live = _visibleLiveTotals(active, _buildCalendar());
        const cab = document.getElementById('cabinet-picker-label')?.textContent?.trim() || '';
        window.NrNotify?.push({
            title: 'РНП обновлён',
            detail: `${cab ? cab + ' · ' : ''}заказы ${live.orders.toLocaleString('ru')} · показы РК ${live.adImp.toLocaleString('ru')} · клики РК ${live.adClicks.toLocaleString('ru')}`,
            key: `rnp-load-${_cab || 'x'}`,
        });
    }

    // ─── HISTORICAL ORDERS SYNC (from wb_orders table) ───────────────────────
    function _aggregateOrdersToDaily(orders, nmId) {
        const byDate = {};
        (orders || []).forEach(o => {
            if (nmId != null && Number(o.nm_id) !== Number(nmId)) return;
            const date = (o.order_date || '').split('T')[0];
            if (!date) return;
            if (!byDate[date]) byDate[date] = { count: 0, sum: 0, sppSum: 0, sppCnt: 0 };
            if (!o.is_return) {
                byDate[date].count++;
                byDate[date].sum += Number(o.price || 0);
                const spp = o.data?.spp ?? o.data?.Spp;
                if (spp != null && Number(spp) > 0) {
                    byDate[date].sppSum += Number(spp);
                    byDate[date].sppCnt++;
                }
            }
        });
        return Object.entries(byDate).map(([date, d]) => ({
            cabinet_id: _cab, nm_id: Number(nmId), date,
            orders_count: d.count,
            orders_sum: d.sum,
            avg_check: d.count > 0 ? d.sum / d.count : 0,
            spp_pct: d.sppCnt > 0 ? d.sppSum / d.sppCnt : 0,
            updated_at: new Date().toISOString()
        }));
    }

    // Client-side upsert of rnp_daily_data from raw orders removed — auto-sync
    // already aggregates wb_orders → rnp_daily_data on the server.

    async function _syncAllOrdersHistory(_nmIds) {
        return;
    }

    async function _syncOrdersHistory(_nmId) {
        return;
    }

    // ─── FINANCE REPORT SYNC ─────────────────────────────────────────────────
    // wb-proxy finance_report → POST sales-reports/detailed, period daily.
    // Fetch ONCE per cabinet (no nmId filter), filter client-side per article.
    async function _fetchFinanceAgg(nmId) {
        const now = new Date();
        const dateTo   = _wbTodayStr(now);
        const dateFrom = _wbTodayStr(new Date(Date.UTC(+dateTo.slice(0, 4), +dateTo.slice(5, 7) - 2, 1, 12)));
        const cacheKey = `${_cab}_${dateFrom}_${dateTo}`;
        const filterRows = rows => rows.filter(r => String(r.nm_id) === String(nmId));

        if (_financeCache.key === cacheKey && Date.now() - _financeCache.ts < 30 * 60 * 1000) {
            return filterRows(_financeCache.rows);
        }
        // sessionStorage survives page reloads within the tab
        try {
            const stored = JSON.parse(sessionStorage.getItem('rnp_fin_' + cacheKey) || 'null');
            if (stored && Date.now() - stored.ts < 30 * 60 * 1000 && Array.isArray(stored.rows)) {
                _financeCache = { key: cacheKey, rows: stored.rows, ts: stored.ts };
                return filterRows(stored.rows);
            }
        } catch (e) {}

        let rows;
        try {
            rows = await _callProxyTimed('finance_report', { dateFrom, dateTo, aggregate: true }, _cab);
        } catch (e) {
            // 429 etc — negative-cache for 5 min so we don't hammer WB
            console.warn('[RNP] finance_report:', e.message);
            _financeCache = { key: cacheKey, rows: [], ts: Date.now() - 25 * 60 * 1000 };
            return [];
        }
        if (!Array.isArray(rows)) rows = [];
        _financeCache = { key: cacheKey, rows, ts: Date.now() };
        try { sessionStorage.setItem('rnp_fin_' + cacheKey, JSON.stringify({ rows, ts: Date.now() })); } catch (e) {}
        return filterRows(rows);
    }

    async function _syncFinanceRange(nmId) {
        if (_mp() !== 'wb') return;
        if (!_callProxy) return;
        try {
            const rows = await _fetchFinanceAgg(nmId);
            if (!rows.length) return;

            const byDate = {};
            rows.forEach(row => {
                const date = row.date || (row.sale_dt || '').split('T')[0];
                if (!date) return;
                if (!byDate[date]) byDate[date] = { sc: 0, ss: 0, tt: 0, log: 0, sto: 0, rc: 0, rateSum: 0, rateN: 0 };
                const d = byDate[date];
                d.sc  += Number(row.sc  || 0);
                d.ss  += Number(row.ss  || 0);
                d.tt  += Number(row.tt  || 0);
                d.rc  += Number(row.rc  || 0);
                d.log += Number(row.log || 0);
                d.sto += Number(row.sto || 0);
                // Daily RUB→KGS rate from the report (proxy: retail_amount / rub amount).
                // Sanity range guards against garbage from unexpected currencies.
                const rate = Number(row.rate || 0);
                if (rate > 0.5 && rate < 200) { d.rateSum += rate; d.rateN++; }
            });

            const upserts = Object.entries(byDate).map(([date, d]) => {
                const total       = d.sc + d.rc;
                const buyoutPct   = total > 0 ? d.sc / total * 100 : 0;
                const returnPct   = total > 0 ? d.rc / total * 100 : 0;
                const commission  = d.ss - d.tt;
                const commPct     = d.ss > 0 ? commission / d.ss * 100 : 0;
                const logPct      = d.ss > 0 ? d.log / d.ss * 100 : 0;
                const stoPct      = d.ss > 0 ? d.sto / d.ss * 100 : 0;
                const logUnit     = d.sc > 0  ? d.log / d.sc      : 0;
                const wbRate      = d.rateN > 0 ? d.rateSum / d.rateN : 0;
                const rec = {
                    cabinet_id: _cab, nm_id: nmId, date,
                    sales_count: d.sc,   sales_sum: d.ss,
                    returns_count: d.rc, buyout_pct: buyoutPct, return_pct: returnPct,
                    to_transfer: d.tt,   to_transfer_unit: d.sc > 0 ? d.tt / d.sc : 0,
                    logistics_per_unit: logUnit, logistics_pct: logPct,
                    storage_sum: d.sto,  storage_pct: stoPct,
                    commission_pct: commPct,
                    updated_at: new Date().toISOString()
                };
                if (wbRate > 0) rec.wb_rate = wbRate;
                return rec;
            });
            if (upserts.length) {
                const { error } = await _db.from('rnp_daily_data').upsert(upserts, { onConflict: 'cabinet_id,nm_id,date' });
                if (error && /wb_rate/.test(error.message || '')) {
                    // Migration 20260703_rnp_costs_rate.sql not applied yet — save without the rate
                    upserts.forEach(u => { delete u.wb_rate; });
                    await _db.from('rnp_daily_data').upsert(upserts, { onConflict: 'cabinet_id,nm_id,date' });
                }
            }
        } catch(e) { console.warn('[RNP] syncFinance:', e.message); }
    }

    // ─── SALES FUNNEL (Analytics API v3) ─────────────────────────────────────
    // WB limit: only the last 7 days. Older days stay in rnp_daily_data cache.
    async function _syncFunnelHistory(nmIdOrIds, onProgress) {
        if (_mp() !== 'wb') return;
        if (!_callProxy) return;
        const nmIds = (Array.isArray(nmIdOrIds) ? nmIdOrIds : [nmIdOrIds])
            .map(Number).filter(n => n > 0);
        if (!nmIds.length) return;
        // WB принимает в воронке не больше 20 артикулов за запрос (иначе 400 «too many nmIds»): отправляем пачками
        if (nmIds.length > 20) {
            const parts = []; for (let i = 0; i < nmIds.length; i += 20) parts.push(nmIds.slice(i, i + 20));
            for (let k = 0; k < parts.length; k++) { await _syncFunnelHistory(parts[k]); if (onProgress) onProgress(k + 1, parts.length); }
            return;
        }
        const now = new Date();
        const dateTo = _wbTodayStr(now);
        const dateFrom = _wbAddDays(dateTo, -6);
        if (onProgress) onProgress(1, 1);

        let resp;
        try {
            resp = await _callProxyTimed('sales_funnel_history', {
                dateFrom,
                dateTo,
                nmIds,
                aggregationLevel: 'day',
            }, _cab);
        } catch (e) {
            console.warn('[RNP] funnel error:', e.message);
            return;
        }
        if (!resp) return;

        const idSet = new Set(nmIds.map(String));
        const upserts = [];
        const items = Array.isArray(resp) ? resp : (resp?.data || []);
        for (const item of items) {
            const nmId = Number(item.product?.nmId || item.nmId);
            if (!idSet.has(String(nmId))) continue;
            for (const day of (item.history || [])) {
                const date = (day.date || '').split('T')[0];
                if (!date) continue;
                const opens = Number(day.openCount || 0);
                const cart  = Number(day.cartCount || 0);
                const funnelOrders = _funnelDayOrders(day);
                const rec = {
                    cabinet_id: _cab, nm_id: nmId, date,
                    impressions: opens,
                    clicks: opens,
                    ctr_pct: opens > 0 ? cart / opens * 100 : 0,
                    basket_count: cart,
                    basket_pct: Number(day.addToCartConversion || 0),
                    funnel_order_conv: Number(day.cartToOrderConversion || 0),
                    updated_at: new Date().toISOString(),
                };
                if (funnelOrders != null) rec.orders_count = funnelOrders;
                // Настоящее число заказов из воронки (orderCount) — отдельно, для сверки с кабинетом WB.
                const rawOrders = _funnelPickNum(day, ['orderCount', 'ordersCount', 'orders', 'order_count']);
                if (rawOrders != null) rec.funnel_orders = Math.round(rawOrders);
                upserts.push(rec);
            }
        }

        if (!upserts.length) {
            console.info('[RNP] funnel: no data returned');
            return;
        }

        console.info(`[RNP] funnel: ${upserts.length} nm-days synced (WB last 7 days)`);
        await _db.from('rnp_daily_data').upsert(upserts, { onConflict: 'cabinet_id,nm_id,date' });
        upserts.forEach(u => {
            const row = _ensureCacheDay(u.nm_id, u.date);
            row.impressions = u.impressions;
            row.clicks = u.clicks;
            row.ctr_pct = u.ctr_pct;
            row.basket_count = u.basket_count;
            row.basket_pct = u.basket_pct;
            row.funnel_order_conv = u.funnel_order_conv;
            if (u.orders_count != null) row.orders_count = u.orders_count;
            if (u.funnel_orders != null) row.funnel_orders = u.funnel_orders;
        });
    }

    // ─── PROMOTION / AD SYNC (WB API v2/v3) ─────────────────────────────────
    // Показы, клики и расход РК берутся только из advertising_daily_stats (advertising-sync раз в 6 часов,
    // разбивка по артикулам внутри кампании): см. _mergeAdStatsFromDb. Раньше здесь по каждому артикулу ещё раз
    // запрашивалась статистика WB за период больше 31 дня (WB такое не отдаёт) и писалась копия в
    // rnp_daily_data, которая отставала с 03.09 и только нагружала лимиты WB. Функция оставлена как пустая,
    // чтобы не ломать вызовы (refresh, RNP.syncAds).
    async function _syncAdStats(_nmId) {
        return 0;
    }

    // ─── AGGREGATION ──────────────────────────────────────────────────────────
    function _aggWeek(map, dates) {
        const rows = dates.map(d => _withFunnelOrders(map[d])).filter(Boolean);
        if (!rows.length) {
            return {
                orders_count: 0, orders_sum: 0, sales_count: 0, sales_sum: 0,
                impressions: 0, clicks: 0, basket_count: 0,
                ad_impressions: 0, ad_clicks: 0, ad_spend: 0, ad_orders: 0, ad_basket: 0, ad_revenue: 0,
            };
        }
        const SUM = ['orders_count','orders_sum','sales_count','sales_sum','orders_fbs','sales_fbs','returns_count','cancels_count','transit_count','ad_impressions','ad_clicks',
                     'ad_basket','ad_orders','ad_spend','ad_revenue','fbs_ship_missing','to_transfer','profit','net_payout','tax_sum','giveaways','in_production',
                     'impressions','clicks','basket_count',
                     'realization','penalty_sum','delivery_sum','storage_sum','deduction_sum','storage_raw',
                     'log_to_client_sum','log_to_client_cnt',
                     'log_sale','log_cancel_to','log_cancel_from','log_return','log_other','ff_ship','ff_storage','acquiring_sum','compensation_sum','comm_base','comm_true','acceptance_sum','pen_dims','pen_accept','pen_sub','pen_cancel','pen_pvz','pen_supply','pen_other','ad_charged','ded_prem','ded_bonus','ded_move','ded_cross','ded_supply','ded_misc','ded_rest','ad_spend_order','ad_spend_click','ad_spend_site','comp_pts','comp_adj'];
        const AVG = ['spp_pct','avg_check','price_base','price_disc','price_spp','disc_pct','buyout_pct','return_pct','logistics_per_unit','logistics_pct',
                     'storage_pct','ctr_pct','basket_pct','drr_pct','drr_sales_pct','margin_pct','roi_pct','ad_ctr','ad_cro','ad_cpc','wb_share_pct',
                     'funnel_order_conv','wb_rate'];
        const LAST = ['stock_warehouse','stock_transit','stock_total','plan_orders','plan_sales',
                      'plan_impressions','plan_clicks','plan_drr','plan_ad_spend','competitor_basket','competitor_orders',
                      'competitor_cro','competitor_ctr'];
        const a = {};
        SUM.forEach(k => a[k] = rows.reduce((s, r) => s + (r[k] || 0), 0));
        a.tax_days = rows.reduce((s, r) => s + _taxOf(r.date, _outDay(r)), 0); // ставка зависит от даты: налог периода складываем из дней
        a.ad_charged = rows.reduce((s, r) => s + _adCut(r), 0); // без этого «ИТОГ» артикула WB был без рекламы
        AVG.forEach(k => {
            const vs = rows.map(r => r[k] || 0).filter(v => v > 0);
            a[k] = vs.length ? vs.reduce((s,v) => s + v, 0) / vs.length : 0;
        });
        LAST.forEach(k => a[k] = rows[rows.length - 1]?.[k] || 0);
        // Проценты логистики и хранения за период — взвешенные по сумме продаж.
        const wSales = rows.reduce((s, r) => s + (Number(r.sales_sum) || 0), 0);
        ['logistics_pct', 'storage_pct'].forEach(k => {
            a[k] = wSales > 0 ? rows.reduce((s, r) => s + (Number(r[k]) || 0) * (Number(r.sales_sum) || 0), 0) / wSales : 0;
        });
        return a;
    }

    // Подстроки «Штрафы» и «Прочие удержания» (только в «Общем»): вид → поле дня и подпись.
    const FIN_SPLITS = {
        penalty_sum: { cls: 'pen', hint: 'Штрафы WB по видам', subs: [
            { key: 'pen_dims',   label: 'Габариты' },
            { key: 'pen_accept', label: 'Приёмка' },
            { key: 'pen_sub',    label: 'Подмены МП' },
            { key: 'pen_cancel', label: 'Отмены МП' },
            { key: 'pen_pvz',    label: 'Возвраты ПВЗ' },
            { key: 'pen_supply', label: 'Недовоз по поставке' },
            { key: 'pen_other',  label: 'Другое' },
        ] },
        deduction_sum: { cls: 'ded', hint: 'Удержания WB по видам', subs: [
            { key: 'ded_adv',   label: 'WB Продвижение' },
            { key: 'ded_jam',   label: 'Подписка «Джем»' },
            { key: 'ded_util',  label: 'Утилизация товара' },
            { key: 'ded_other', label: 'Другое' },
        ] },
        // «Прочие удержания и доплаты» в лесенке расходов: за что удержано, по видам; доплаты и компенсации уменьшают сумму
        other_disp: { cls: 'ded', hint: 'За что удержано: по видам', subs: [
            { key: 'acceptance_sum', label: 'Приёмка и обработка' },
            { key: 'ded_jam',   label: 'Подписка «Джем»' },
            { key: 'ded_util',  label: 'Утилизация товара' },
            { key: 'ded_other', label: 'Другое' },
            { key: 'ded_add',   label: 'Доплаты (минус)' },
        ] },
        // «Логистика»: по причинам из финотчёта WB; отмены показываем отдельно, это самые дорогие доставки
        delivery_sum: { cls: 'log', hint: 'Логистика по причинам', subs: [
            { key: 'log_sale',        label: 'Продажа → клиенту' },
            { key: 'log_cancel_to',   label: 'Отмена → клиенту' },
            { key: 'log_cancel_from', label: 'Отмена ← от клиента' },
            { key: 'log_return',      label: 'Возврат ← от клиента' },
            { key: 'log_other',       label: 'Прочая' },
            { key: 'log_cancel_pct',  label: 'Доля отмен %', type: 'pct' },
            { key: 'logistics_pct',   label: 'Логистика %', type: 'pct' },
            { key: 'log_to_pvz_avg',  label: 'До ПВЗ ср., сом', type: 'avg' },
        ] },
        // «Фулфилмент»: отправки и хранение по артикулам, доп. услуги из журнала ФФ (только в «Общем»)
        ff_sum: { cls: 'ff', hint: 'Фулфилмент: отправки, хранение, доп. услуги', subs: [
            { key: 'ff_ship',    label: 'Отправки',     type: 'ff' },
            { key: 'ff_storage', label: 'Хранение',     type: 'ff' },
            { key: 'ff_extra',   label: 'Доп. услуги',  type: 'ff' },
        ] },
    };
    // «Прочие удержания и доплаты» у Ozon: свои виды (Premium Pro и отзывы — точно из начислений, остальное из отчёта Ozon по полумесяцам)
    const FIN_SPLITS_OZ_DED = { cls: 'ded', hint: 'За что удержано: по видам Ozon', subs: [
        { key: 'ded_prem',  label: 'Premium Pro и отзывы', type: 'ff' },
        { key: 'ded_bonus', label: 'Бонусы продавца', type: 'ff' },
        { key: 'ded_move',  label: 'Перемещение и вывоз', type: 'ff' },
        { key: 'ded_cross', label: 'Кросс-докинг', type: 'ff' },
        { key: 'ded_supply', label: 'Поставка: доп. услуги, недостача, излишки', type: 'ff' },
        { key: 'ded_misc',  label: 'Прочее: реклама на сайте, отзывы, брак', type: 'ff' },
        { key: 'ded_rest',  label: 'Прочее и возмещения', type: 'ff' },
    ] };
    // Суммируются только денежные подстроки (проценты считаются заново после суммирования)
    // Комиссия WB в процентах считается от цены продавца (retail_price_withdisc_rub): именно от неё WB берёт свой процент.
    // Если по строке цены продавца нет (старые данные), остаётся прежний расчёт от реализации.
    function _commPct(m) {
        const base = Number(m.comm_base) || 0;
        if (base > 0) return Math.max(0, (Number(m.comm_true) || 0) / base * 100);
        return (m.realization || 0) > 0 ? (m.wb_commission || 0) / m.realization * 100 : 0;
    }
    // Доля отмен и логистика на штуку считаются заново после суммирования
    function _logDerived(m) {
        const dl = Number(m.delivery_sum) || 0;
        m.log_cancel_pct = dl > 0 ? ((Number(m.log_cancel_to) || 0) + (Number(m.log_cancel_from) || 0)) / dl * 100 : 0;
        m.log_per_unit = (Number(m.sales_count) || 0) > 0 ? dl / m.sales_count : 0;
    }
    const FIN_SPLITS_OZ_COMM = { cls: 'com', hint: 'Комиссия до и после баллов за скидки', subs: [
        { key: 'comm_gross',   label: 'Комиссия до баллов',                    type: 'ff' },
        { key: 'comm_pts_neg', label: 'Баллы за скидки',                       type: 'ff' },
        { key: 'comm_adj_neg', label: 'Корректировка вознаграждения',          type: 'ff' },
        { key: 'comm_left',    label: 'Остаток баллов (в доставку и услуги)',  type: 'ff' },
    ] };
    const FIN_SPLIT_KEYS = [...new Set(Object.values(FIN_SPLITS).flatMap(g => g.subs.filter(x => x.type !== 'pct' && x.type !== 'avg' && x.type !== 'ff').map(x => x.key)))];

    FIN_SPLITS.comm_after = FIN_SPLITS_OZ_COMM;
    // Реклама Ozon по типам списаний (за заказ, за клик, на сайте): только у Ozon
    const FIN_SPLITS_OZ_AD = { cls: 'ded', hint: 'Реклама по типам списаний Ozon', subs: [
        { key: 'adc_order', label: 'Оплата за заказ', type: 'ff' },
        { key: 'adc_click', label: 'Оплата за клик', type: 'ff' },
        { key: 'adc_site',  label: 'Реклама на сайте (баннер)', type: 'ff' },
    ] };
    const _finDef = (key) => (key === 'ad_charged' ? (_mp() === 'ozon' ? FIN_SPLITS_OZ_AD : null) : FIN_SPLITS[key]);
    const DERIVED_SUM_KEYS = [
        'orders_count','orders_sum','sales_count','sales_sum','sales_net','orders_fbs','sales_fbs','returns_count','cancels_count','transit_count',
        'impressions','clicks','basket_count','ad_impressions','ad_clicks','ad_basket','ad_orders','ad_spend','ad_revenue','fbs_ship_missing',
        'to_transfer','profit','net_payout','tax_sum','cost_price_val','giveaways','storage_sum',
        'realization','penalty_sum','delivery_sum','deduction_sum','storage_raw',
        'log_to_client_sum','log_to_client_cnt','acceptance_sum','to_withdraw','acquiring_sum','compensation_sum','additional_sum','wb_commission','other_net_sum','other_disp',
        ...FIN_SPLIT_KEYS,
        'ff_ship', 'ff_storage', 'ff_extra', 'ff_sum', 'comm_base', 'comm_true', 'ad_charged', 'ded_prem', 'ded_bonus', 'ded_move', 'ded_cross', 'ded_supply',  'ded_misc', 'ded_rest', 'ad_spend_order', 'ad_spend_click', 'ad_spend_site', 'adc_order', 'adc_click', 'adc_site', 'comp_pts', 'comp_adj', 'comm_after', 'comm_gross', 'comm_pts_neg', 'comm_adj_neg', 'comm_left',
    ];

    function _cabinetWbRate(active, date) {
        const rates = active.map(a => Number(_dataCache[a.nm_id]?.[date]?.wb_rate || 0))
            .filter(r => r > 0.5 && r < 200);
        const avgWb = rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : 0;
        // Ручной курс на дату важнее среднего по отчёту — _rateFor это и делает
        return _rateFor(date, { wb_rate: avgWb });
    }

    function _rateForCol(col, active) {
        if (col.type === 'day') return _cabinetWbRate(active, col.date);
        const dates = col.dates || [];
        if (dates.length) {
            const rs = dates.map(d => _cabinetWbRate(active, d)).filter(r => r > 0);
            return rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : 0;
        }
        return 0;
    }

    function _mergeDerivedMetrics(parts) {
        if (!parts.length) return null;
        const a = {};
        const nk = DERIVED_SUM_KEYS.length;
        for (let i = 0; i < nk; i++) a[DERIVED_SUM_KEYS[i]] = 0;
        for (const d of parts) for (let i = 0; i < nk; i++) { const k = DERIVED_SUM_KEYS[i], v = Number(d[k]); if (v) a[k] += v; }
        const rates = parts.map(d => Number(d.wb_rate || 0)).filter(r => r > 0.5 && r < 200);
        a.wb_rate = rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : 0;
        a.avg_check = a.orders_count > 0 ? a.orders_sum / a.orders_count : 0;
        a.avg_check_sales = a.sales_count > 0 ? a.sales_sum / a.sales_count : 0;
        const totalSales = a.sales_count + a.returns_count;
        // Выкуп как у WB: продажи от заказов (у WB в кабинете считается так же).
        a.buyout_pct = a.orders_count > 0 ? a.sales_count / a.orders_count * 100 : 0;
        a.return_pct = totalSales > 0 ? a.returns_count / totalSales * 100 : 0;
        const finTotal = a.sales_count + (a.cancels_count || 0) + a.returns_count;
        a.buyout_fin_pct = finTotal > 0 ? a.sales_count / finTotal * 100 : 0;
        a.ctr_pct = a.impressions > 0 ? a.clicks / a.impressions * 100 : 0;
        a.basket_pct = a.clicks > 0 ? a.basket_count / a.clicks * 100 : 0;
        a.orders_conv_pct = a.basket_count > 0 ? a.orders_count / a.basket_count * 100 : 0;
        a.cro_pct = a.clicks > 0 ? a.orders_count / a.clicks * 100 : 0;
        a.ad_ctr = a.ad_impressions > 0 ? a.ad_clicks / a.ad_impressions * 100 : 0;
        a.ad_cro = a.ad_clicks > 0 ? a.ad_orders / a.ad_clicks * 100 : 0;
        a.ad_cpc = a.ad_clicks > 0 ? a.ad_spend / a.ad_clicks : 0;
        a.ad_cpo = a.ad_orders > 0 ? a.ad_spend / a.ad_orders : 0;
        a.ad_cpm = a.ad_impressions > 0 ? a.ad_spend / a.ad_impressions * 1000 : 0;
        a.ad_roas = a.ad_spend > 0 ? (a.ad_revenue || 0) / a.ad_spend : 0;
        // WB не отдаёт общие показы карточки, поэтому доли считаем по переходам в карточку.
        a.ad_imp_pct = a.clicks > 0 ? Math.min(100, a.ad_clicks / a.clicks * 100) : 0;
        a.organic_imp_pct = a.clicks > 0 ? Math.max(0, 100 - a.ad_imp_pct) : 0;
        // ДРР от суммы заказов (всё в сомах).
        const ordersSomAll = parts.reduce((s, d) => s + (Number(d.orders_sum) || 0) * _rateFor(d.date, d), 0);
        a.drr_pct = ordersSomAll > 0 ? a.ad_spend / ordersSomAll * 100 : 0;
        // ДРРп: тот же расход, но от суммы продаж (а не заказов).
        const salesSomForDrr = parts.reduce((s, d) => s + (Number(d.sales_sum) || 0) * _rateFor(d.date, d), 0);
        a.drr_sales_pct = salesSomForDrr > 0 ? a.ad_spend / salesSomForDrr * 100 : 0;
        const revenue = parts.reduce((s, d) => {
            const er = _rateFor(d.date, d);
            return s + (Number(d.to_transfer) || 0) * er;
        }, 0);
        a.margin_pct = revenue > 0 ? a.profit / revenue * 100 : 0;
        a.roi_pct = a.cost_price_val > 0 ? a.profit / a.cost_price_val * 100 : 0;
        a.to_transfer_unit = a.sales_count > 0 ? a.to_transfer / a.sales_count : 0;
        a.profit_per_unit = a.sales_count > 0 ? a.profit / a.sales_count : 0;
        // Проценты за период — взвешенные по сумме продаж, а не среднее по дням (дни без продаж их занижали).
        const wPct = (k) => {
            const w = parts.reduce((s, d) => s + (Number(d.sales_sum) || 0), 0);
            return w > 0 ? parts.reduce((s, d) => s + (Number(d[k]) || 0) * (Number(d.sales_sum) || 0), 0) / w : 0;
        };
        a.logistics_pct = wPct('logistics_pct');
        a.storage_pct = wPct('storage_pct');
        a.commission_pct = parts.reduce((s, d) => s + (d.commission_pct || 0), 0) / Math.max(parts.length, 1);
        _logDerived(a);
        a.comm_pct_real = _commPct(a);
        a.acq_pct = (a.realization || 0) > 0 ? (a.acquiring_sum || 0) / a.realization * 100 : 0;
        const salesSomAll = parts.reduce((s, d) => s + (Number(d.sales_sum) || 0) * _rateFor(d.date, d), 0);
        const adFromSalesAll = salesSomAll > 0 ? a.ad_spend / salesSomAll * 100 : 0;
        a.wb_share_pct = (a.logistics_pct || 0) + (a.storage_pct || 0) + (a.commission_pct || 0) + adFromSalesAll;
        const logClCnt = parts.reduce((s, d) => s + (Number(d.log_to_client_cnt) || 0), 0);
        const logClSom = parts.reduce((s, d) => s + (Number(d.log_to_client_sum) || 0) * _rateFor(d.date, d), 0);
        a.log_to_pvz_avg = logClCnt > 0 ? logClSom / logClCnt : 0;
        const logUnits = parts.map(d => d.logistics_per_unit || 0).filter(v => v > 0);
        a.logistics_per_unit = logUnits.length ? logUnits.reduce((s, v) => s + v, 0) / logUnits.length : 0;
        return a;
    }

    /** Ozon: баллы за скидки и корректировка вознаграждения сначала гасят комиссию, остаток баллов идёт в доставку и услуги (владелец, 23 ноября 2026).
     *  «К выводу» и прибыль не меняются: это другое разложение тех же денег. */
    function _ozCommAfter(d) {
        const pts = Number(d.comp_pts) || 0, adj = Number(d.comp_adj) || 0, comp = pts + adj, k = Number(d.wb_commission) || 0;
        const used = Math.min(k, comp);
        d.comm_gross = k;
        d.comm_pts_neg = comp > 0 ? -pts * used / comp : 0;
        d.comm_adj_neg = comp > 0 ? -adj * used / comp : 0;
        d.comm_after = k - used;
        d.comm_left = comp - used;
    }

    // Одна отрисовка «Общего» просит один и тот же день несколько раз (столбец дня, «ИТОГ», верхняя полоса): считаем его один раз.
    let _dayMemo = null;
    function _cabinetDayDerived(active, date) {
        if (!_dayMemo) return _cabinetDayCalc(active, date);
        if (_dayMemo.active !== active) _dayMemo = { active, map: new Map() };
        if (!_dayMemo.map.has(date)) _dayMemo.map.set(date, _cabinetDayCalc(active, date));
        return _dayMemo.map.get(date);
    }
    /** Дни «Общего» считаем порциями по 12 мс между кадрами: 188 артикулов × 34 дня одним куском держали экран 150 мс.
     *  false: пока считали, начата более свежая отрисовка, эту бросаем. */
    let _genSeq = 0;
    async function _warmDays(active, cal, map, seq) {
        const days = cal.mode === 'month' ? cal.months.flatMap(m => m.dates) : [...cal.weeks.flatMap(w => w.dates), ...cal.days.map(d => d.date)];
        const mark = {}; let t = performance.now();
        _colsMem.clear(); _cabinetColsCacheVal = mark;
        for (let i = 0; i < days.length; i++) {
            if (!map.has(days[i])) map.set(days[i], _cabinetDayCalc(active, days[i]));
            if (performance.now() - t < 12) continue;
            await _yieldMain();
            if (seq !== _genSeq || _activeNm !== GENERAL_TAB) return false;
            if (_loading) { map.clear(); return true; } // началась загрузка: считаем остаток сразу, одним куском
            if (_cabinetColsCacheVal !== mark) { map.clear(); i = -1; _colsMem.clear(); _cabinetColsCacheVal = mark; } // пришли новые цифры: считаем заново
            t = performance.now();
        }
        return true;
    }
    function _cabinetDayCalc(active, date) {
        const today = _wbTodayStr();
        const derive = (list) => list.map(a => {
            const raw = _dataCache[a.nm_id]?.[date] || (date > today ? null : {
                date, orders_count: 0, orders_sum: 0, sales_count: 0, sales_sum: 0,
                impressions: 0, clicks: 0, ad_impressions: 0, ad_clicks: 0, ad_spend: 0,
            });
            return _derive(raw, a);
        }).filter(Boolean);
        const mp = _mp(), t = _cabTotals[date];
        if (mp === 'ozon') {
            const m = _mergeDerivedMetrics(derive(active));
            if (!m) return m;
            const b = _ozBal[date]; m.ozon_balance = b ? (b.rc != null ? b.rc : b.c) : null; m.ozon_payout = _ozPay[date] != null ? _ozPay[date] : null;
            return t && !_activeGroup ? _applyCabinetTotals(m, t, date) : _ozCabinetDay(m);
        }
        if (_activeGroup) return _mergeDerivedMetrics(derive(active));
        const oz = mp === 'wb' ? [] : active.filter(a => Number(a.nm_id) >= 8e9);
        if (!oz.length || !t) return _applyCabinetTotals(_mergeDerivedMetrics(derive(active)), t, date);
        // «Вместе»: итоги финотчёта есть только у WB, поэтому каждая площадка считается отдельно и складывается.
        // Раньше из реализации одного WB вычиталась себестоимость обеих площадок.
        const w = _applyCabinetTotals(_mergeDerivedMetrics(derive(active.filter(a => Number(a.nm_id) < 8e9))), t, date);
        const o = _ozCabinetDay(_mergeDerivedMetrics(derive(oz)));
        if (!w || !o) return w || o;
        o.comm_base = o.realization; o.comm_true = o.wb_commission;
        const m = _mergeDerivedMetrics([w, o]);
        m.wb_balance = w.wb_balance; m.wb_for_withdraw = w.wb_for_withdraw;
        return m;
    }

    // Ozon: итогов кабинета из финотчёта WB нет, «К выводу» и комиссия считаются из строк Ozon (к перечислению и реализации).
    function _ozCabinetDay(m) {
        if (!m) return m;
        m.to_withdraw = (Number(m.to_transfer) || 0) - (Number(m.delivery_sum) || 0) - (Number(m.storage_sum) || 0) - (Number(m.penalty_sum) || 0) - (Number(m.ad_spend) || 0);
        m.wb_commission = Math.max(0, (Number(m.realization) || 0) - (Number(m.to_transfer) || 0));
        _ozCommAfter(m);
        m.other_net_sum = Number(m.deduction_sum) || 0; // удержания по позициям отчёта Ozon: баллы и комиссионные пары сюда не входят
        m.ded_other = m.other_net_sum;
        m.other_disp = m.other_net_sum;
        return m;
    }

    // «Общий» = весь кабинет, а не сумма включённых в РНП товаров: берём итоги дня из финотчёта WB и рекламы кабинета.
    function _applyCabinetTotals(m, t, date) {
        if (!m || !t) return m;
        const n = (v) => Number(v) || 0;
        // прочие расходы на единицу (из настроек артикулов) к финотчёту не относятся, их сохраняем как есть
        const otherCosts = Math.max(0, (m.net_payout || 0) - (m.profit || 0) - (m.cost_price_val || 0));
        m.realization = n(t.realization);
        m.to_transfer = n(t.to_transfer);
        m.delivery_sum = n(t.delivery);
        m.penalty_sum = n(t.penalty);
        m.deduction_sum = n(t.deduction);
        FIN_SPLIT_KEYS.forEach(k => { m[k] = n(t[k]); });
        _logDerived(m);
        m.comm_base = n(t.comm_base); m.comm_true = n(t.comm_true);
        if (t.comm_base != null) m.sales_net = m.comm_base;
        if (_ffShow && _mp() !== 'ozon') {
            const ex = n(_ffExtra[date]);
            const er = _rateFor(date, { wb_rate: m.wb_rate });
            m.ff_extra = ex;
            m.ff_sum = (m.ff_ship || 0) + (m.ff_storage || 0) + ex;
            m.net_payout = (m.net_payout || 0) - ex * er;
            m.profit = (m.profit || 0) - ex * er;
        }
        m.acceptance_sum = n(t.acceptance);
        m.to_withdraw = n(t.to_withdraw);
        m.acquiring_sum = n(t.acquiring);
        m.compensation_sum = n(t.compensation);
        m.additional_sum = n(t.additional);
        m.wb_commission = Math.max(0, m.realization - m.acquiring_sum - (m.to_transfer - m.compensation_sum));
        // Реклама в «К выводу» = то, что WB удержал в этот день («WB Продвижение»); в «Прочие» она не входит
        m.ad_charged = n(t.ded_adv);
        m.other_net_sum = m.deduction_sum - m.ad_charged - m.additional_sum - m.compensation_sum; // расход со знаком «плюс», как остальные строки; эквайринг отдельной строкой
        m.other_disp = m.other_net_sum + (Number(m.acceptance_sum) || 0); // «Прочие удержания» показывают и приёмку (она раскрывается внутри)
        m.ded_add = -(m.additional_sum + m.compensation_sum);
        m.comm_pct_real = _commPct(m);
        m.acq_pct = (m.realization || 0) > 0 ? (m.acquiring_sum || 0) / m.realization * 100 : 0;
        m.wb_balance = t.balance_current == null ? null : n(t.balance_current);
        m.wb_for_withdraw = t.balance_for_withdraw == null ? null : n(t.balance_for_withdraw);
        m.to_transfer_unit = m.sales_count > 0 ? m.to_transfer / m.sales_count : 0;
        m.logistics_pct = m.realization > 0 ? m.delivery_sum / m.realization * 100 : 0;
        m.storage_pct = m.realization > 0 ? m.storage_sum / m.realization * 100 : 0;
        m.drr_pct = m.orders_sum > 0 ? m.ad_spend / m.orders_sum * 100 : 0;
        m.drr_sales_pct = m.sales_sum > 0 ? m.ad_spend / m.sales_sum * 100 : 0;
        m.ad_cpc = m.ad_clicks > 0 ? m.ad_spend / m.ad_clicks : 0;
        m.ad_cpm = m.ad_impressions > 0 ? m.ad_spend / m.ad_impressions * 1000 : 0;
        m.ad_roas = m.ad_spend > 0 ? (m.ad_revenue || 0) / m.ad_spend : 0;
        m.ff_sum = (m.ff_ship || 0) + (m.ff_storage || 0) + (m.ff_extra || 0);
        const out0 = m.to_transfer + m.additional_sum - m.delivery_sum - m.storage_sum - m.penalty_sum - m.acceptance_sum - m.deduction_sum;
        m.tax_sum = _taxOf(date, out0);
        // Как «Итого к оплате» WB: перечисление + доплаты − логистика − хранение − приёмка − штрафы − все удержания (в них и реклама), затем ФФ и налог
        m.net_payout = out0 - m.ff_sum - m.tax_sum;
        m.profit = m.net_payout - (m.cost_price_val || 0) - otherCosts;
        m.profit_per_unit = m.sales_count > 0 ? m.profit / m.sales_count : 0;
        m.margin_pct = m.to_transfer > 0 ? m.profit / m.to_transfer * 100 : 0;
        m.roi_pct = m.cost_price_val > 0 ? m.profit / m.cost_price_val * 100 : 0;
        m.wb_share_pct = m.logistics_pct + m.storage_pct + (m.commission_pct || 0)
            + (m.sales_sum > 0 ? m.ad_spend / m.sales_sum * 100 : 0);
        return m;
    }

    // Ключ набора включённых артикулов: при выключении артикула/группы итоги «Общего» пересчитываются.
    let _cabTotalsKey = '';
    function _generalKey(cal) {
        const dates = _calAllDates(cal);
        const ids = _rnpVisibleArticles().map(a => Number(a.nm_id)).sort((a, b) => a - b).join(',');
        return `${_cab}|${dates[0] || ''}|${dates[dates.length - 1] || ''}|${ids}`;
    }

    // Баланс Ozon по дням (ozon_balance_daily): сразу из кэша устройства, свежее подтягиваем и перерисовываем только если изменилось
    let _ozBal = {};
    let _ozPay = {};
    let _ozBalCab = null;
    const _ozBalKey = (cab) => 'nr_oz_bal_v3_' + cab;
    const _ozPayKey = (cab) => 'nr_oz_pay_v1_' + cab;
    // Баланс и выплаты Ozon: баланс приходит в рублях, пересчитываем в сомы по курсу дня (как реклама); выплаты вносятся вручную в сомах
    async function _loadOzBalance(cal) {
        const cab = _cab;
        if (!cab || !_db) return;
        if (_ozBalCab !== cab) {
            _ozBalCab = cab; _ozBal = {}; _ozPay = {};
            try { const raw = JSON.parse(localStorage.getItem(_ozBalKey(cab)) || 'null'); if (raw && typeof raw === 'object') _ozBal = raw; } catch (e) { /* без кэша */ }
            try { const raw = JSON.parse(localStorage.getItem(_ozPayKey(cab)) || 'null'); if (raw && typeof raw === 'object') _ozPay = raw; } catch (e) { /* без кэша */ }
        }
        const dates = _calAllDates(cal);
        if (!dates.length) return;
        try {
            const [balRes, payRes, rateRes] = await Promise.all([
                _db.from('ozon_balance_daily').select('d,closing,opening').eq('cabinet_id', cab).gte('d', dates[0]).lte('d', dates[dates.length - 1]),
                Promise.resolve(_db.from('ozon_payouts').select('d,amount').eq('cabinet_id', cab).gte('d', dates[0]).lte('d', dates[dates.length - 1])).catch(() => null),
                _db.from('exchange_rates').select('date,rate').eq('pair', 'RUB_KGS').order('date', { ascending: true }).range(0, 400),
            ]);
            // Без курса рубли легли бы в память как сомы: остаётся прежний кэш
            if (balRes.error || rateRes.error || _cab !== cab) return;
            const rates = ((rateRes && rateRes.data) || []).map((x) => [String(x.date).split('T')[0], Number(x.rate)]).filter((x) => x[1] > 0);
            const rateOn = (d) => { let r = rates.length ? rates[0][1] : 1; for (const [dd, rr] of rates) { if (dd <= d) r = rr; else break; } return r; };
            const fresh = {};
            (balRes.data || []).forEach((r) => { const d = String(r.d).split('T')[0]; const k = rateOn(d); fresh[d] = { c: Math.round((Number(r.closing) || 0) * k * 100) / 100, o: Math.round((Number(r.opening) || 0) * k * 100) / 100, rc: Math.round((Number(r.closing) || 0) * 100) / 100, ro: Math.round((Number(r.opening) || 0) * 100) / 100 }; });
            const changed = JSON.stringify(fresh) !== JSON.stringify(Object.fromEntries(Object.keys(fresh).map((k) => [k, _ozBal[k]])));
            Object.assign(_ozBal, fresh);
            try { localStorage.setItem(_ozBalKey(cab), JSON.stringify(_ozBal)); } catch (e) { /* места нет */ }
            let payChanged = false;
            if (payRes && !payRes.error && Array.isArray(payRes.data)) {
                const fp = {}; payRes.data.forEach((r) => { fp[String(r.d).split('T')[0]] = Number(r.amount) || 0; });
                dates.forEach((d) => { const nv = fp[d] != null ? fp[d] : null; if ((_ozPay[d] != null ? _ozPay[d] : null) !== nv) { payChanged = true; if (nv == null) delete _ozPay[d]; else _ozPay[d] = nv; } });
                try { localStorage.setItem(_ozPayKey(cab), JSON.stringify(_ozPay)); } catch (e) { /* места нет */ }
            }
            if (changed || payChanged) { _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null; }
        } catch (e) { /* остаётся кэш */ }
    }

    /** Ручной ввод выплаты Ozon за день (сом). Пусто или 0 убирает запись. Сразу видно в таблице, запись уходит в фоне. */
    async function saveOzPayout(date, val) {
        if (!_cab || !_db || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return;
        const cab = _cab;
        const num = parseFloat(String(val).replace(/\s/g, '').replace(',', '.'));
        const has = isFinite(num) && num !== 0;
        if (has) _ozPay[date] = num; else delete _ozPay[date];
        try { localStorage.setItem(_ozPayKey(cab), JSON.stringify(_ozPay)); } catch (e) { /* места нет */ }
        _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null;
        _renderActiveTable().catch(() => {});
        try {
            const q = has
                ? await _db.from('ozon_payouts').upsert({ cabinet_id: cab, d: date, amount: num, updated_at: new Date().toISOString() }, { onConflict: 'cabinet_id,d' })
                : await _db.from('ozon_payouts').delete().eq('cabinet_id', cab).eq('d', date);
            if (q && q.error) throw new Error(q.error.message);
        } catch (e) {
            if (window.NrUi && NrUi.toast) NrUi.toast('error', 'Выплата не сохранилась', 'Нажмите ещё раз, цифра пока только на этом устройстве.');
        }
    }

    const _monday = (d) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };

    /** Списание рекламы WB по артикулам. WB удерживает рекламу одной суммой за неделю и не говорит, за какой товар,
     *  поэтому сумма дня делится по расходу кампаний за ту же неделю (пн–вс): доли складываются ровно в списание.
     *  totals: { 'ГГГГ-ММ-ДД': { ded_adv } }, stats: [{ d, nm, spend }]; результат в поле adv_nm дня списания.
     *  Статистики за неделю почти нет: не угадываем, сумма остаётся только в «Общем». */
    function _splitAdv(totals, stats) {
        const n = (v) => Number(v) || 0, weeks = {}, charged = {};
        const days = Object.keys(totals).filter(d => n(totals[d].ded_adv) !== 0);
        days.forEach(d => { const w = _monday(d); charged[w] = (charged[w] || 0) + n(totals[d].ded_adv); });
        stats.forEach(x => {
            const w = _monday(x.d); if (!(w in charged) || !(n(x.spend) > 0)) return;
            const k = weeks[w] = weeks[w] || { sum: 0, by: {} };
            k.sum += n(x.spend); k.by[x.nm] = (k.by[x.nm] || 0) + n(x.spend);
        });
        days.forEach(d => {
            const w = _monday(d), k = weeks[w], out = {};
            if (k && k.sum >= charged[w] / 2) Object.keys(k.by).forEach(nm => { out[nm] = n(totals[d].ded_adv) * k.by[nm] / k.sum; });
            totals[d].adv_nm = out;
        });
        return totals;
    }

    /** Списание рекламы строки «артикул × день»: у Ozon своё поле, у WB доля в списании дня. */
    function _adCut(r, nm) {
        return Number(r.ad_charged != null ? r.ad_charged : ((_cabTotals[r.date] || {}).adv_nm || {})[Number(nm) || Number(r.nm_id)]) || 0;
    }

    async function _loadCabinetTotals(cal) {
        _cabTotalsKey = _generalKey(cal);
        if (!_db || !_cab) return;
        if (_mp() === 'ozon') { Object.keys(_cabTotals).forEach((k) => delete _cabTotals[k]); await _loadOzBalance(cal); return; }
        const cab0 = _cab, fresh = {};
        const allDates = _calAllDates(cal);
        if (!allDates.length) return;
        // Все запросы уходят сразу (раньше шли один за другим), разбираем по порядку: подстроки ложатся на готовые итоги.
        const dFrom = allDates[0], dTo = allDates[allDates.length - 1], ids = _rnpVisibleArticles().map(a => Number(a.nm_id));
        const go = (q) => Promise.resolve(q).catch(error => ({ data: null, error }));
        const rpc = (fn, f, t) => go(_db.rpc(fn, { p_cabinet: _cab, p_from: f, p_to: t, p_nm_ids: ids }));
        const totQ = rpc('rnp_cabinet_totals', dFrom, dTo), splitQ = rpc('rnp_cabinet_fin_split', dFrom, dTo), adQ = _adRows(allDates).catch(() => []);
        const commQ = rpc('rnp_cabinet_comm', dFrom, dTo), logQ = rpc('rnp_cabinet_log_split', dFrom, dTo);
        const ffQ = go(_db.from('ff_settings').select('rnp_show_ff').eq('cabinet_id', _cab).maybeSingle());
        const ledQ = go(_db.from('ff_ledger').select('kind,title,amount,entry_date').eq('cabinet_id', _cab).neq('kind', 'payment').gte('entry_date', dFrom).lte('entry_date', dTo).range(0, 999));
        try {
            const { data, error } = await totQ;
            if (error) throw error;
            (data || []).forEach(r => { fresh[String(r.d).split('T')[0]] = r; });
        } catch (e) {
            console.warn('[RNP] rnp_cabinet_totals:', e.message || e);
        }
        // Раскладка «Штрафы» и «Прочие удержания» по видам (подстроки). Нет функции в базе — просто без подстрок.
        try {
            const { data: sp, error: spErr } = await splitQ;
            if (spErr) throw spErr;
            (sp || []).forEach(r => {
                const k = String(r.d).split('T')[0];
                if (fresh[k]) Object.assign(fresh[k], r, { d: fresh[k].d });
            });
            if (Object.values(fresh).some(x => Number(x.ded_adv))) {
                _splitAdv(fresh, (await adQ).flatMap(x => _adNmsFromDay(x.data).map(k => ({ d: String(x.stat_date).slice(0, 10), nm: _adNmId(k), spend: k.sum || k.spend })).filter(k => k.nm)));
            }
        } catch (e) {
            console.warn('[RNP] rnp_cabinet_fin_split:', e.message || e);
        }
        // Доп. услуги ФФ из журнала (ff_ledger): без артикула, только в «Общем». Запись с периодом «[с..по]» делится по дням поровну.
        try {
            const [st, lr] = await Promise.all([ffQ, ledQ]);
            const ex = {};
            if (st && st.data && st.data.rnp_show_ff === true && lr && !lr.error) {
                (lr.data || []).filter(r => r.kind !== 'payment').forEach(r => {
                    const amt = Number(r.amount) || 0, mm = /^\[(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})\]/.exec(r.title || '');
                    const days = mm ? allDates.filter(d => d >= mm[1] && d <= mm[2]) : [];
                    if (days.length) days.forEach(d => { ex[d] = (ex[d] || 0) + amt / days.length; });
                    else { const d = String(r.entry_date).slice(0, 10); ex[d] = (ex[d] || 0) + amt; }
                });
            }
            _ffExtra = ex;
        } catch (e) { _ffExtra = {}; }
        // Цена продавца и комиссия по ней: для процента комиссии
        try {
            const { data: cm, error: cmErr } = await commQ;
            if (cmErr) throw cmErr;
            (cm || []).forEach(r => { const k = String(r.d).split('T')[0]; if (fresh[k]) { fresh[k].comm_base = r.comm_base; fresh[k].comm_true = r.comm_true; } });
        } catch (e) { console.warn('[RNP] rnp_cabinet_comm:', e.message || e); }
        // Логистика по причинам (подстроки «Логистики»)
        try {
            const { data: lg, error: lgErr } = await logQ;
            if (lgErr) throw lgErr;
            (lg || []).forEach(r => {
                const k = String(r.d).split('T')[0];
                if (fresh[k]) Object.assign(fresh[k], r, { d: fresh[k].d });
            });
        } catch (e) {
            console.warn('[RNP] rnp_cabinet_log_split:', e.message || e);
        }
        if (cab0 === _cab && (Object.keys(fresh).length || !Object.keys(_cabTotals).length)) _cabTotals = fresh;
    }

    function _cabinetAggWeek(active, dates) {
        const daily = dates.map(d => _cabinetDayDerived(active, d)).filter(Boolean);
        const agg = _mergeDerivedMetrics(daily);
        if (agg) {
            // Баланс не суммируется: за период берём последний сохранённый на конец периода.
            const last = [...daily].reverse().find(x => x.wb_balance != null);
            agg.wb_balance = last ? last.wb_balance : null;
            agg.wb_for_withdraw = last ? last.wb_for_withdraw : null;
            const lastOz = [...daily].reverse().find(x => x.ozon_balance != null);
            agg.ozon_balance = lastOz ? lastOz.ozon_balance : null;
            agg.ozon_opening = lastOz ? lastOz.ozon_opening : null;
            { const ps = daily.filter((x) => x.ozon_payout != null); agg.ozon_payout = ps.length ? ps.reduce((t, x) => t + (Number(x.ozon_payout) || 0), 0) : null; }
        }
        return agg;
    }

    function _cabinetPeriodSummary(active, cal) {
        if (cal.mode === 'month') {
            const cur = cal.months.find(m => m.isCurrent)
                || [...cal.months].reverse().find(m => !m.isFuture)
                || cal.months[0];
            if (!cur) return {};
            const dates = cur.dates.filter(d => d <= cal.todayStr);
            return _cabinetAggWeek(active, dates.length ? dates : cur.dates) || {};
        }
        const dates = cal.days.filter(d => !d.isFuture).map(d => d.date);
        return _cabinetAggWeek(active, dates.length ? dates : cal.days.map(d => d.date)) || {};
    }

    // «Общий», группы и выбранные артикулы, посчитанные за этот период: возврат к ним без пересчёта
    const _colsMem = new Map();
    const _colsKey = (active, cal) => `${_cab}:${cal.mode}:${cal.todayStr}:${active.length}:${_activeGroup || ''}`;
    function _buildCabinetCols(active, cal) {
        const cacheKey = _colsKey(active, cal);
        if (!_cabinetColsCacheVal) _colsMem.clear(); // цифры обновились: прежние столбцы не годятся
        const had = _colsMem.get(cacheKey);
        if (had) return had;

        let result;
        if (cal.mode === 'month') {
            const allDates = cal.months.flatMap(m => m.dates);
            const totalCol = {
                type: 'total', colKey: 'ytd-total', label: 'ИТОГ',
                dates: allDates,
                data: _cabinetAggWeek(active, allDates),
            };
            const monthCols = cal.months.map(m => ({
                ...m,
                data: _cabinetAggWeek(active, m.dates),
            }));
            result = [totalCol, ...monthCols];
        } else {
        const weekCols = cal.weeks.map(w => ({
            ...w,
            colKey: w.weekStart || w.dates[0],
            data: _cabinetAggWeek(active, w.dates),
        }));
        const allPrevDates = cal.weeks.flatMap(w => w.dates);
        const totalCol = allPrevDates.length ? {
            type: 'total', colKey: 'prev-total', label: 'ИТОГ',
            dates: allPrevDates,
            data: _cabinetAggWeek(active, allPrevDates),
        } : null;
        const dayCols = cal.days.map(d => ({
            ...d,
            colKey: d.date,
            data: _cabinetDayDerived(active, d.date),
        }));
        result = totalCol ? [...weekCols, totalCol, ...dayCols] : [...weekCols, ...dayCols];
        }

        _cabinetColsCacheKey = cacheKey;
        _cabinetColsCacheVal = result;
        if (_colsMem.size > 7) _colsMem.delete(_colsMem.keys().next().value);
        _colsMem.set(cacheKey, result);
        return result;
    }

    function _buildCabinetRateRow(cols, active) {
        return ''; // курс не нужен: все суммы в сомах
        // eslint-disable-next-line no-unreachable
        const cells = cols.map((col, ci) => {
            const rate = _rateForCol(col, active);
            const isToday = col.isToday || col.isCurrent;
            const isDay = col.type === 'day';
            const isMonth = col.type === 'month';
            const isWeek = col.type === 'week';
            const isTotal = col.type === 'total';
            const cls = [
                isDay ? 'rnp-day-col' : '',
                isMonth ? 'rnp-month-col' : '',
                isToday ? 'rnp-cell-today' : '',
                isWeek ? 'rnp-cell-week' : '',
                isTotal ? 'rnp-cell-total' : '',
                'rnp-cell-rate',
            ].filter(Boolean).join(' ');
            const sticky = _stickyDataAttrs(ci, cols);
            const colWCls = isDay ? 'rnp-day-col' : (isMonth ? 'rnp-month-col' : 'rnp-data-col');
            const str = rate > 0 ? rate.toFixed(4).replace('.', ',') : '—';
            const src = isDay ? _rateSourceLabel(col.date, null) : '';
            const hint = rate > 0
                ? (src ? ` title="Источник: ${src}"` : '')
                : ' title="Нет курса на эту дату — впишите в настройках или дождитесь НБКР"';
            return `<td class="${cls} ${colWCls}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}${hint}>${str}</td>`;
        }).join('');
        return `<tr class="rnp-rate-row">
          <td class="rnp-metric-col rnp-metric-bold">Курс ₽ → сом</td>
          <td class="rnp-spark-col"></td>${cells}
        </tr>`;
    }

    /** «Общий»: ответственные за кабинет (с ручкой, чтобы добавить человека) и кнопка заметок по дням — как у отдельного артикула. */
    function _buildGeneralHeadMeta() {
        const names = Array.isArray(_settings.responsibles) ? _settings.responsibles : [];
        const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const hasNotes = Object.values(_notesCache[-1] || {}).some(n => n && (n.text || n.image));
        const on = _notesVisible ? ' is-on active' : '';
        return `<th class="rnp-th-metric" rowspan="${_notesVisible ? 4 : 3}"><div class="rnp-head-meta rnp-head-meta--general">
          <span class="rnp-resp-list" title="Ответственные за кабинет">${names.length ? names.map(n => `<i>${esc(n)}</i>`).join('') : '<em>Ответственный</em>'}</span>
          <button type="button" class="rnp-resp-pen" title="Добавить или изменить ответственных" onclick="RNP.editResponsibles()">✎</button>
          <button type="button" class="rnp-price-btn up" title="Поднять цену всей группы на WB" onclick="RNP.openGroupPrice(1)">▲</button>
          <button type="button" class="rnp-price-btn dn" title="Снизить цену всей группы на WB" onclick="RNP.openGroupPrice(-1)">▼</button>
          <button type="button" class="rnp-head-notes-btn${on}" title="${_notesVisible ? 'Скрыть заметки по дням' : 'Показать заметки по дням'}" onclick="RNP.toggleNotes(!RNP.notesVisible())">${_noteSvg()}<span>Заметки${hasNotes ? ' •' : ''}</span></button>
        </div></th>`;
    }

    function editResponsibles() {
        const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        let list = Array.isArray(_settings.responsibles) ? _settings.responsibles.slice() : [];
        const ov = document.createElement('div');
        ov.className = 'nx-ov'; ov.style.zIndex = 200030;
        const draw = () => {
            ov.innerHTML = `<div class="nx-modal fbr-modal"><h3>Ответственные за кабинет</h3><p class="nx-sm">Кто ведёт этот кабинет (цены, РНП). Показывается в левом верхнем углу «Общего».</p>
              <div class="rnp-resp-edit">${list.map((n, i) => `<span class="rnp-resp-chip">${esc(n)}<button type="button" data-rm="${i}" title="Убрать">×</button></span>`).join('') || '<span class="rnp-resp-empty">Пока никого</span>'}</div>
              <label class="fbr-l">Добавить человека<input type="text" id="rnp-resp-in" maxlength="40" placeholder="Имя"></label>
              <div class="fbr-btns"><button type="button" class="nx-go" data-add="1">Добавить</button><button type="button" class="nx-b" data-done="1">Готово</button></div></div>`;
            const inp = ov.querySelector('#rnp-resp-in'); if (inp) inp.focus();
        };
        const add = () => { const v = (ov.querySelector('#rnp-resp-in').value || '').trim(); if (v && list.length < 20 && !list.includes(v)) { list.push(v); } draw(); };
        const done = async () => {
            ov.remove();
            await _saveSettings({ options: { responsibles: list } });
            _renderActiveTable();
        };
        ov.addEventListener('click', (e) => {
            if (e.target === ov || e.target.closest('[data-done]')) return done();
            if (e.target.closest('[data-add]')) return add();
            const rm = e.target.closest('[data-rm]'); if (rm) { list.splice(Number(rm.dataset.rm), 1); draw(); }
        });
        ov.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        draw();
        document.body.appendChild(ov);
    }

    // ─── DERIVED METRICS ──────────────────────────────────────────────────────
    function _derive(r, art) {
        if (!r) return null;
        const d = _withFunnelOrders({ ...r }, true);
        const cost = (art?.cost_price || 0); // already in soms
        const logisticsUnitSom = (art?.logistics_unit || 0);   // сом, baseline from settings
        const otherCostsUnitSom = _otherCostsUnit(art); // сом, from settings
        // Курс дня: exchange_rates (ручной/НБКР) → курс из отчёта WB → настройки
        const er = _rateFor(d.date, d);

        // Overlay manual benchmarks (plans are per-column via _applyColPlans)
        const md = art?.manual_data || {};
        const MANUAL_KEYS = ['in_production','giveaways',
                             'competitor_basket','competitor_orders','competitor_ctr','competitor_cro'];
        MANUAL_KEYS.forEach(k => {
            if (md[k] !== undefined && md[k] !== null && Number(md[k]) > 0) {
                d[k] = Number(md[k]);
            }
        });

        d.plan_orders_pct = d.plan_orders > 0 ? d.orders_count / d.plan_orders * 100 : 0;
        d.plan_sales_pct  = d.plan_sales  > 0 ? d.sales_count  / d.plan_sales  * 100 : 0;
        d.plan_fulfillment_pct = (d.plan_orders_pct > 0 && d.plan_sales_pct > 0)
            ? (d.plan_orders_pct + d.plan_sales_pct) / 2
            : (d.plan_orders_pct || d.plan_sales_pct || 0);
        d.avg_check_sales = d.sales_count > 0 ? (d.sales_sum || 0) / d.sales_count : 0;
        // Продажи минус возвраты по цене продавца. WB: comm_base (продажи − возвраты из финотчёта); Ozon: реализация уже без возвратов.
        // Отчёт по дню ещё не прочитан, а продажи есть: «—», а не ноль.
        d.sales_net = _mp() !== 'wb' && !d.comm_base ? (Number(d.realization) || 0) : (d.comm_base == null && d.sales_sum > 0 ? null : Number(d.comm_base) || 0);
        d.to_transfer_unit = d.sales_count > 0 ? (d.to_transfer || 0) / d.sales_count : 0;
        // ДРР как у WB: расход на рекламу от суммы заказов. Расход РК уже в сомах, заказы в рублях — переводим по курсу дня.
        const ordersSom = (d.orders_sum || 0) * er;
        d.drr_pct = ordersSom > 0 ? (d.ad_spend || 0) / ordersSom * 100 : 0;
        const salesSomDrr = (d.sales_sum || 0) * er;
        d.drr_sales_pct = salesSomDrr > 0 ? (d.ad_spend || 0) / salesSomDrr * 100 : 0;
        d.ad_cpo = d.ad_orders > 0 ? (d.ad_spend || 0) / d.ad_orders : 0;
        d.ad_cpm = d.ad_impressions > 0 ? (d.ad_spend || 0) / d.ad_impressions * 1000 : 0;
        d.ad_roas = d.ad_spend > 0 ? (d.ad_revenue || 0) / d.ad_spend : 0;
        const salesSomForShare = (d.sales_sum || 0) * er;
        const adFromSalesPct = salesSomForShare > 0 ? (d.ad_spend || 0) / salesSomForShare * 100 : 0;

        // Логистика: real report data (delivery_rub, RUB → сом by day's rate) wins;
        // when the report has nothing for the day — baseline "Логистика ед." from settings.
        const units = (d.sales_count || 0);
        if ((d.logistics_per_unit || 0) > 0) {
            d.logistics_per_unit = d.logistics_per_unit * er;
        } else if (logisticsUnitSom > 0 && units > 0) {
            d.logistics_per_unit = logisticsUnitSom;
        }
        if (!((d.logistics_pct || 0) > 0) && logisticsUnitSom > 0 && units > 0) {
            const ssSom = (d.sales_sum || 0) * er;
            d.logistics_pct = ssSom > 0 ? logisticsUnitSom * units / ssSom * 100 : 0;
        }
        d.wb_share_pct = (d.logistics_pct || 0) + (d.storage_pct || 0) + (d.commission_pct || 0) + adFromSalesPct;
        // Средняя стоимость одной доставки до ПВЗ покупателя (выкуп и невыкуп), всё в сомах.
        d.log_to_pvz_avg = (d.log_to_client_cnt || 0) > 0 ? (d.log_to_client_sum || 0) / d.log_to_client_cnt * er : 0;

        // Прибыль по финотчёту WB. «К перечислению» (ppvz_for_pay) ещё не учитывает логистику, хранение,
        // штрафы и прочие удержания — их вычитаем отдельно. Всё из отчёта уже в сомах.
        // Себестоимость — только за штуки, которые остались у покупателя (продажи минус возвраты).
        const revenue  = (d.to_transfer || 0) * er;
        const wbCosts  = ((d.delivery_sum || 0) + (d.storage_sum || 0) + (d.penalty_sum || 0) + (d.deduction_sum || 0) + (d.acceptance_sum || 0)) * er;
        const netUnits = units - (d.returns_count || 0); // со знаком: возврат в день без продаж возвращает себестоимость
        const totalCost = netUnits * cost;
        const otherCosts = netUnits * otherCostsUnitSom;
        d.cost_price_val  = totalCost; // Себестоимость = (продажи − возвраты), шт × себест. за ед.
        // Фулфилмент (отправки + хранение ФФ) и налог (процент от «К выводу») идут расходами до себестоимости; прибыль = К выводу.
        _logDerived(d);
        // Комиссия WB: реализация − эквайринг − (к перечислению − компенсации); у артикула считается так же, как по кабинету
        d.acquiring_sum   = Number(d.acquiring_sum) || 0;
        d.wb_commission   = Math.max(0, (d.realization || 0) - d.acquiring_sum - ((d.to_transfer || 0) - (Number(d.compensation_sum) || 0)));
        d.comm_pct_real   = _commPct(d);
        d.acq_pct         = (d.realization || 0) > 0 ? (d.acquiring_sum || 0) / d.realization * 100 : 0;
        _ozCommAfter(d);
        d.ff_sum          = (d.ff_ship || 0) + (d.ff_storage || 0);
        // Ozon отдаёт списания по дням сам; у WB это доля артикула в недельном списании (_splitAdv), дневной расход кампаний сюда не идёт
        d.ad_charged      = _adCut(d, art && art.nm_id);
        if (_mp() === 'ozon') {
            const adSum = (Number(d.ad_spend_order) || 0) + (Number(d.ad_spend_click) || 0) + (Number(d.ad_spend_site) || 0);
            const adK = adSum > 0 ? (d.ad_charged || 0) / adSum : 0;
            d.adc_order = (Number(d.ad_spend_order) || 0) * adK; d.adc_click = (Number(d.ad_spend_click) || 0) * adK; d.adc_site = (Number(d.ad_spend_site) || 0) * adK;
        }
        d.tax_sum         = d.tax_days != null ? d.tax_days : _taxOf(d.date, revenue - wbCosts - d.ad_charged);
        d.net_payout      = revenue - wbCosts - d.ad_charged - d.ff_sum * er - d.tax_sum;   // «К выводу»: все расходы, до себестоимости
        d.net_payout_unit = units > 0 ? d.net_payout / units : 0;
        d.storage_per_unit = units > 0 ? (d.storage_sum || 0) / units : 0;
        d.ad_per_unit = units > 0 ? (d.ad_spend || 0) / units : 0;
        d.ff_per_unit = units > 0 ? d.ff_sum / units : 0;
        d.profit          = d.net_payout - totalCost - otherCosts;                      // Прибыль: после себестоимости
        d.profit_per_unit = units > 0 ? d.profit / units : 0;
        d.margin_pct      = revenue > 0 ? d.profit / revenue * 100 : 0;
        d.roi_pct         = totalCost > 0 ? d.profit / totalCost * 100 : 0;

        // Funnel derived
        // Общих показов карточки WB не отдаёт: доли считаем по переходам в карточку.
        const opens = (d.clicks || 0);
        d.ad_imp_pct      = opens > 0 ? Math.min(100, (d.ad_clicks || 0) / opens * 100) : 0;
        d.organic_imp_pct = opens > 0 ? Math.max(0, 100 - d.ad_imp_pct) : 0;
        d.buyout_pct      = (d.orders_count || 0) > 0 ? (d.sales_count || 0) / d.orders_count * 100 : 0;
        // Выкуп по финотчёту: продажи ÷ (продажи + отказы + возвраты).
        const finTotal = (d.sales_count || 0) + (d.cancels_count || 0) + (d.returns_count || 0);
        d.buyout_fin_pct  = finTotal > 0 ? (d.sales_count || 0) / finTotal * 100 : 0;
        d.orders_conv_pct = (d.funnel_order_conv > 0)
            ? d.funnel_order_conv
            : ((d.basket_count || 0) > 0 ? (d.orders_count || 0) / d.basket_count * 100 : 0);
        d.cro_pct         = (d.clicks || 0) > 0 ? (d.orders_count || 0) / d.clicks * 100 : 0;
        if (!d.ctr_pct && (d.impressions || 0) > 0) {
            d.ctr_pct = (d.clicks || 0) / d.impressions * 100;
        }
        return d;
    }

    // ─── FORMATTERS ───────────────────────────────────────────────────────────
    function _fmt(val, type) {
        if (val === null || val === undefined || val === '') return null;
        const n = parseFloat(val);
        if (isNaN(n)) return null;
        if (n === 0 && type !== 'pct' && type !== 'pct2') return '0';
        switch (type) {
            case 'int':  return Math.round(n).toLocaleString('ru');
            case 'som':  return Math.round(n).toLocaleString('ru');
            case 'pct':  return n.toFixed(1).replace('.', ',') + '%';
            case 'pct0': return Math.round(n) + '%';
            case 'pct2': return n.toFixed(2).replace('.', ',') + '%';
            case 'dec2': return n.toFixed(2).replace('.', ',');
        }
        return n;
    }

    function _numFitClass(str) {
        const s = String(str ?? '');
        if (!s || s === '—') return 'rnp-num';
        const digits = s.replace(/\D/g, '').length;
        const n = Math.abs(parseFloat(s.replace(/\s/g, '').replace(',', '.')));
        // минус и лишний разряд («-482 900», «-1 931 600») не помещались и обрезались: чем длиннее, тем мельче
        const len = s.length >= 10 ? ' rnp-num--xl' : s.length >= 8 ? ' rnp-num--l' : '';
        if (digits >= 7 || n >= 1e6) return 'rnp-num rnp-num--m' + len;
        if (len) return 'rnp-num' + len;
        // телефон: «100,0%» и «20,00%» (6 знаков) не помещаются в узкую колонку дня и обрезались справа
        const pct = s.length >= 5 && (s.endsWith('%') || _isPhone()) ? ' rnp-num--p' : ''; // «13,3%», «-167,2%», на телефоне и «1 152»
        if (_isPhone() && s.length >= 6) return 'rnp-num rnp-num--m' + pct;
        return 'rnp-num' + pct;
    }

    // Телефон: узкие колонки дней. Целые от 10 000: «12к», «215к», «1,1м».
    function _compactNum(s) {
        // проценты от 100 без десятых: «-108,3%» не влезает в колонку дня
        const p = /^(-?\d{3,}),\d+%$/.exec(s);
        if (p) return Math.round(parseFloat(s.replace(',', '.'))) + '%';
        if (!/^-?[\d\s\u00a0]+$/.test(s)) return s;
        const n = Number(s.replace(/[\s\u00a0]/g, ''));
        const a = Math.abs(n);
        if (!Number.isFinite(n) || a < 10000) return s;
        if (a >= 1e6) return (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + 'м';
        if (a >= 100000) return Math.round(n / 1000) + 'к';
        return (n / 1000).toFixed(1).replace('.', ',').replace(',0', '') + 'к';
    }

    function _fitNum(str) {
        if (str == null || str === '') return '';
        const s = String(str);
        if (s === '—') return s;
        const c = _isPhone() ? _compactNum(s) : s;
        return `<span class="${_numFitClass(c)}">${c}</span>`;
    }

    function _cellColor(val, hm) {
        if (!hm || val === null || val === undefined) return '';
        const n = parseFloat(val);
        if (isNaN(n)) return '';
        switch (hm) {
            case 'high':   return n >= 70 ? 'rnp-green' : n >= 50 ? 'rnp-yellow' : 'rnp-red';
            case 'low':    return n <= 20 ? 'rnp-green' : n <= 35 ? 'rnp-yellow' : 'rnp-red';
            case 'profit': return n > 0 ? 'rnp-green' : n < 0 ? 'rnp-red' : '';
            case 'cost':   return n > 0 ? 'rnp-red' : '';
            case 'margin': return n >= 20 ? 'rnp-green' : n >= 10 ? 'rnp-yellow' : 'rnp-red';
            case 'plan':
            case 'planStrong':
                return n >= 100 ? 'rnp-green' : n >= 80 ? 'rnp-yellow' : 'rnp-red';
        }
        return '';
    }

    /** How the actual (ЗАКАЗЫ / Продажи) sits vs the matching day/week plan.
     *  Empty when there is no plan — future days and blank plan cells stay plain. */
    function _planHitKind(actual, plan) {
        const p = Number(plan);
        if (!Number.isFinite(p) || p <= 0) return '';
        const a = Number(actual);
        const pct = ((Number.isFinite(a) ? a : 0) / p) * 100;
        if (pct >= 100) return 'hit';
        if (pct >= 80) return 'mid';
        return 'miss';
    }

    // ─── RENDER SETTINGS ──────────────────────────────────────────────────────
    function _activeArticleCount() {
        return _articles.filter(a => a.is_active).length;
    }

    function _updateSettingsActiveCounts() {
        const n = _activeArticleCount();
        const total = _articles.length;
        const nEl = document.getElementById('rnp-settings-active-n');
        if (nEl) nEl.textContent = String(n);
        const tEl = document.getElementById('rnp-settings-total-n');
        if (tEl) tEl.textContent = String(total);
        const label = document.getElementById('rnp-settings-arts-label');
        if (label) label.textContent = `${n} / ${total} в РНП`;
        _patchGroupCounts();
    }

    function _patchSettingsToggleUi(nmId, isActive) {
        const btn = document.querySelector(`#rnp-settings-articles-tbody [data-toggle-nm="${nmId}"]`);
        if (!btn) return;
        btn.style.background = isActive ? '#22a05a' : '#b4b4bd';
        const knob = btn.querySelector('span');
        if (knob) knob.style.left = isActive ? '18px' : '2px';
        const row = btn.closest('.rnp-st-art');
        if (row) row.classList.toggle('is-off', !isActive);
    }

    function _settingsHost() {
        return document.getElementById('rnp-settings-modal-body')
            || document.getElementById('tab-rnp-settings');
    }

    function _settingsShellReady() {
        const el = _settingsHost();
        return !!(el
            && el.querySelector('.rnp-settings-articles-scroll')
            && document.getElementById('rnp-settings-articles-tbody'));
    }

    let _stOpen = null; // какие группы раскрыты в настройках (по названию)

    function _stGroupsList() {
        return _groupByCategory(_articles);
    }

    function _stEsc(x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

    function _stArtRowHtml(a) {
        const sa = _stEsc(_sellerArticle(a));
        const on = !!a.is_active;
        return `<div class="rnp-st-art${on ? '' : ' is-off'}" data-key="${a.nm_id}" data-nm="${a.nm_id}">
          ${_imgHtml(a, 'rnp-st-photo', 'c246x328')}
          <div class="rnp-st-ids" onclick="RNP.copyArtIds(${a.nm_id})" title="Нажмите, чтобы скопировать артикул продавца и артикул WB">
            <b>${sa || '—'}</b><span>${a.nm_id}</span>
          </div>
          <span class="rnp-st-mv"><button type="button" onclick="RNP.moveArt(${a.nm_id},-1)" aria-label="Выше">▲</button><button type="button" onclick="RNP.moveArt(${a.nm_id},1)" aria-label="Ниже">▼</button></span>
          <button type="button" data-toggle-nm="${a.nm_id}" onclick="RNP.toggleArt(${a.nm_id})" class="rnp-settings-toggle relative w-9 h-5 rounded-full" aria-label="Показывать артикул в РНП"
            style="background:${on ? '#22a05a' : '#b4b4bd'}"><span style="position:absolute;top:2px;left:${on ? '18px' : '2px'};width:16px;height:16px;border-radius:50%;background:#fff;transition:0.2s"></span></button>
        </div>`;
    }

    function _stGroupHtml(cat, list, open) {
        const on = !_isGroupHidden(cat);
        const key = encodeURIComponent(cat);
        const orig = _origGroupName(cat);
        const shown = on ? list.filter(a => a.is_active).length : 0;
        const wbLine = orig !== cat
            ? `<div class="rnp-st-wb">из WB: ${_stEsc(orig)} · <a href="#" onclick="RNP.resetGroupName(decodeURIComponent('${key}'));return false">сбросить</a></div>` : '';
        return `<div class="rnp-st-group${open ? ' is-open' : ''}${on ? '' : ' is-off'}" data-key="g:${key}" data-g="${key}">
          <div class="rnp-group-vis rnp-st-head">
            <span class="rnp-st-mv"><button type="button" onclick="RNP.moveGroup(decodeURIComponent('${key}'),-1)" aria-label="Выше">▲</button><button type="button" onclick="RNP.moveGroup(decodeURIComponent('${key}'),1)" aria-label="Ниже">▼</button></span>
            <button type="button" class="rnp-st-arrow" onclick="RNP.toggleSettingsGroupOpen(decodeURIComponent('${key}'))" aria-label="Раскрыть группу">▸</button>
            <div class="rnp-st-namewrap">
              <input class="rnp-st-name" value="${_stEsc(cat)}" data-cur="${_stEsc(cat)}" maxlength="120" ondblclick="this.select()"
                onchange="RNP.renameGroup(this.dataset.cur, this.value)" title="Название группы в РНП. Можно переименовать, исходное название WB сохранится">
              ${wbLine}
            </div>
            <span class="rnp-group-vis-n rnp-st-n" data-g-cnt="${key}">${shown} из ${list.length}</span>
            <button type="button" class="rnp-settings-toggle relative w-9 h-5 rounded-full" data-group-key="${key}"
              title="${on ? 'Скрыть группу из РНП' : 'Показать группу в РНП'}"
              style="background:${on ? '#22a05a' : '#b4b4bd'}"
              onclick="RNP.toggleGroupVisible(decodeURIComponent('${key}'))">
              <span style="position:absolute;top:2px;left:${on ? '18px' : '2px'};width:16px;height:16px;border-radius:50%;background:#fff;transition:0.2s"></span>
            </button>
          </div>
          <div class="rnp-st-body">${list.map(_stArtRowHtml).join('')}</div>
        </div>`;
    }

    function _settingsGroupsHtml() {
        const groups = _stGroupsList();
        if (!_stOpen) _stOpen = new Set(groups.length ? [groups[0][0]] : []);
        const active = _articles.filter(a => a.is_active).length;
        const rows = groups.length
            ? groups.map(([cat, list]) => _stGroupHtml(cat, list, _stOpen.has(cat))).join('')
            : `<p class="text-xs" style="color:var(--text-muted)">Артикулы подтянутся автоматически из заказов и карточек WB — ничего нажимать не нужно.</p>`;
        return `<div class="widget-card p-5 rnp-settings-groups">
          <div class="flex items-center justify-between mb-1 flex-wrap gap-2">
            <h3 class="font-semibold" style="color:var(--text-primary)">Группы и артикулы <span id="rnp-settings-arts-label" class="text-xs font-normal" style="color:var(--text-muted)">${active} / ${_articles.length} в РНП</span></h3>
            <div class="flex gap-2 flex-wrap">
              <button onclick="RNP.enableAll(true)" class="ui-btn ui-btn-secondary text-xs">Включить все</button>
              <button onclick="RNP.enableAll(false)" class="ui-btn ui-btn-secondary text-xs">Выключить все</button>
            </div>
          </div>
          <p class="text-xs mb-3 leading-snug" style="color:var(--text-muted)">Артикул виден в РНП, когда включены и его группа, и он сам. Название группы можно изменить, оно сразу поменяется во вкладках. Нажмите на артикул, чтобы скопировать оба номера.</p>
          <div class="rnp-settings-articles-scroll" style="max-height:calc(100vh - 300px);overflow-y:auto;overflow-anchor:none">
            <div id="rnp-settings-articles-tbody" class="rnp-st-tree">${rows}</div>
          </div>
        </div>`;
    }

    function toggleSettingsGroupOpen(cat) {
        if (!_stOpen) _stOpen = new Set();
        if (_stOpen.has(cat)) _stOpen.delete(cat); else _stOpen.add(cat);
        const g = document.querySelector(`.rnp-st-group[data-g="${encodeURIComponent(cat)}"]`);
        if (g) g.classList.toggle('is-open', _stOpen.has(cat));
    }

    // Счётчики «N из M» у групп и в заголовке — без перерисовки списка.
    function _patchGroupCounts() {
        _stGroupsList().forEach(([cat, list]) => {
            const key = encodeURIComponent(cat);
            const el = document.querySelector(`[data-g-cnt="${key}"]`);
            if (el) el.textContent = `${_isGroupHidden(cat) ? 0 : list.filter(a => a.is_active).length} из ${list.length}`;
            const g = document.querySelector(`.rnp-st-group[data-g="${key}"]`);
            if (g) g.classList.toggle('is-off', _isGroupHidden(cat));
        });
    }

    function _copyArtIds(a) {
        const text = `${_sellerArticle(a)} ${a.nm_id}`;
        const done = (ok) => { if (ok) _copyToast('Скопировано: ' + text); };
        if (window.copyTextToClipboard) window.copyTextToClipboard(text).then(done);
    }
    function copyArtIds(nmId) {
        const a = _articles.find(x => x.nm_id == nmId);
        if (a) _copyArtIds(a);
    }

    function _stMigrateName(oldName, newName) {
        const hidden = _hiddenGroupList();
        const nextHidden = hidden.map(h => h === oldName ? newName : h);
        try {
            const order = _catOrder().map(c => c === oldName ? newName : c);
            localStorage.setItem(_catOrderKey(), JSON.stringify(order));
        } catch (e) {}
        if (_activeGroup === oldName) _activeGroup = newName;
        return [...new Set(nextHidden)];
    }

    function renameGroup(current, value) {
        const cur = String(current || '').trim();
        const next = String(value || '').trim().slice(0, 120);
        if (!cur) return;
        const orig = _origGroupName(cur);
        const names = { ...(_settings.groupNames || {}) };
        const finalName = next || orig;
        if (finalName === cur) return;
        if (finalName === orig) delete names[orig]; else names[orig] = finalName;
        const hidden = _stMigrateName(cur, finalName);
        if (_stOpen && _stOpen.has(cur)) { _stOpen.delete(cur); _stOpen.add(finalName); }
        const gOrder = _normGroupOrder(_settings.groupOrder).map(c => c === cur ? finalName : c);
        _saveSettings({ options: { ..._settingsOptions(), groupNames: names, hiddenGroups: hidden, groupOrder: gOrder } }).catch(() => {});
        _syncSettingsGroups();
        _refreshRnpAfterArticleToggle();
    }

    function resetGroupName(current) { renameGroup(current, ''); }

    // Для страницы «Товары»: группы РНП в том же виде (название, исходное название WB, артикулы по порядку); порядок и названия общие с РНП
    function groupsView() {
        try { return _groupByCategory(_articles).map(([name, list]) => ({ name, orig: _origGroupName(name), wb: _wbGroupsOn(), nms: list.map(a => Number(a.nm_id)) })); }
        catch (e) { return []; }
    }
    function setGroupOrder(names) {
        const n = _normGroupOrder(names);
        _settings.groupOrder = n;
        _saveOrder(n, _normArtOrder(_settings.artOrder));
    }

    // Порядок в настройках: сразу двигаем строку на экране, запись в базу идёт в фоне.
    function _saveOrder(groupOrder, artOrder) {
        _saveSettings({ options: { ..._settingsOptions(), groupOrder, artOrder } }).catch(() => {});
        _refreshRnpAfterArticleToggle();
    }
    function _flatArtOrder(groups) {
        const ids = [];
        groups.forEach(([, list]) => list.forEach(a => ids.push(Number(a.nm_id))));
        return ids;
    }
    function moveGroup(cat, dir) {
        const groups = _stGroupsList();
        const names = groups.map(g => g[0]);
        const i = names.indexOf(cat), j = i + (dir < 0 ? -1 : 1);
        if (i < 0 || j < 0 || j >= names.length || names[j] === UNCATEGORIZED || cat === UNCATEGORIZED) return;
        [names[i], names[j]] = [names[j], names[i]];
        _settings.groupOrder = names;
        const tree = document.getElementById('rnp-settings-articles-tbody');
        const els = tree ? [...tree.querySelectorAll(':scope > .rnp-st-group')] : [];
        if (els[i] && els[j]) { if (dir < 0) tree.insertBefore(els[i], els[j]); else tree.insertBefore(els[j], els[i]); }
        _saveOrder(names, _normArtOrder(_settings.artOrder));
    }
    function moveArt(nm, dir) {
        const groups = _stGroupsList();
        const g = groups.find(([, list]) => list.some(a => a.nm_id == nm));
        if (!g) return;
        const list = g[1];
        const i = list.findIndex(a => a.nm_id == nm), j = i + (dir < 0 ? -1 : 1);
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        const order = _flatArtOrder(groups);
        _settings.artOrder = order;
        const row = document.querySelector(`.rnp-st-art[data-nm="${nm}"]`);
        const other = document.querySelector(`.rnp-st-art[data-nm="${list[i].nm_id}"]`);
        if (row && other) { if (dir < 0) row.parentNode.insertBefore(row, other); else row.parentNode.insertBefore(other, row); }
        _saveOrder(_normGroupOrder(_settings.groupOrder), order);
    }

    function _syncSettingsGroups() {
        const host = _settingsHost();
        if (!host) return;
        const html = _settingsGroupsHtml();
        const cur = host.querySelector('.rnp-settings-groups');
        if (cur) {
            const sc = cur.querySelector('.rnp-settings-articles-scroll');
            const top = sc ? sc.scrollTop : 0;
            _preserveRnpScroll(() => { cur.outerHTML = html; });
            const nsc = host.querySelector('.rnp-settings-groups .rnp-settings-articles-scroll');
            if (nsc && top) nsc.scrollTop = top;
            return;
        }
        host.insertAdjacentHTML('beforeend', html);
    }

    function _patchGroupVisUi() {
        document.querySelectorAll('[data-group-key]').forEach(btn => {
            let cat = '';
            try { cat = decodeURIComponent(btn.getAttribute('data-group-key') || ''); } catch (e) { cat = btn.getAttribute('data-group-key') || ''; }
            const on = !_isGroupHidden(cat);
            btn.style.background = on ? '#22a05a' : '#b4b4bd';
            btn.title = on ? 'Скрыть группу из РНП' : 'Показать группу в РНП';
            const knob = btn.querySelector('span');
            if (knob) knob.style.left = on ? '18px' : '2px';
        });
        _patchGroupCounts();
    }

    function toggleGroupVisible(cat) {
        const name = String(cat || '').trim() || UNCATEGORIZED;
        const hidden = new Set(_hiddenGroupList());
        if (hidden.has(name)) hidden.delete(name);
        else hidden.add(name);
        // _saveSettings применяет _settings синхронно до своего внутреннего await — дальше
        // ждать саму запись в базу не нужно, чтобы тумблер переключился в этот же кадр.
        _saveSettings({ options: { ..._settingsOptions(), hiddenGroups: [...hidden] } }).catch(() => {});
        _ensureActiveVisible();
        _patchGroupVisUi();
        _refreshRnpAfterArticleToggle();
    }

    // Настройки РНП по группам (макет «Настройки по группам»): Расчёт, Артикулы, Вид таблицы
    function _mountSettingsTabs(el) {
        const host = el.querySelector('#rnp-st-tabs');
        if (!host || !window.NrGroupTabs) return;
        const apply = (g) => el.querySelectorAll('[data-rst]').forEach(x => x.classList.toggle('nr-gt-off', x.getAttribute('data-rst') !== g));
        const t = window.NrGroupTabs.mount(host, {
            key: 'nr_rnp_st_tab',
            groups: [
                { id: 'calc', n: 'Расчёт', secs: [{ id: 'tax', n: 'Налог' }] },
                { id: 'arts', n: 'Артикулы', c: _articles.length ? _articles.length : null, secs: [{ id: 'list', n: 'Группы и артикулы' }] },
                { id: 'view', n: 'Вид таблицы', secs: [{ id: 'heat', n: 'Подсветка' }] },
            ],
            onChange: apply,
        });
        apply(t.get().g);
    }

    function _renderSettings(opts = {}) {
        const el = _settingsHost();
        if (!el) return;
        if (opts.preserveScroll && !opts.forceFull && _settingsShellReady() && _articles.length) {
            _updateSettingsActiveCounts();
            _syncSettingsGroups();
            return;
        }
        const scrollEl = el.querySelector('.rnp-settings-articles-scroll');
        const scrollTop = opts.preserveScroll && scrollEl ? scrollEl.scrollTop : 0;
        const cabLabel = _cabinetLabel();
        el.innerHTML = `
        <div class="space-y-5">
          ${_settingsPhoneToolsHtml()}
          <div class="flex items-center justify-between gap-3 flex-wrap px-1">
            <button type="button" class="rnp-st-back" onclick="RNP.closeSettings()" aria-label="Назад">‹ Назад</button>
            <h3 id="rnp-settings-title" class="font-semibold flex items-center gap-2" style="color:var(--text-primary)">Настройки РНП</h3>
            <div class="flex items-center gap-3 text-xs" style="color:var(--text-muted)">
              <span>Активных: <b id="rnp-settings-active-n" style="color:var(--text-primary)">${_articles.filter(a=>a.is_active).length}</b> / <span id="rnp-settings-total-n">${_articles.length}</span></span>
              ${cabLabel ? `<span class="rnp-cab-badge">${cabLabel}</span>` : ''}
            </div>
          </div>

          <div id="rnp-st-tabs"></div>
          <div data-rst="calc">${_settingsTaxHtml()}</div>
          <div data-rst="arts">${_settingsGroupsHtml()}</div>
          <div data-rst="view">${_settingsHeatHtml()}</div>
        </div>`;
        _mountSettingsTabs(el);
        if (scrollTop > 0) {
            const nextScroll = el.querySelector('.rnp-settings-articles-scroll');
            if (nextScroll) nextScroll.scrollTop = scrollTop;
        }
    }

    // ─── RENDER MAIN TAB (Google Sheets layout) ─────────────────────────────
    function _rnpDomCab(root) {
        const scope = root || document.getElementById('tab-rnp');
        if (!scope) return '';
        const marked = scope.querySelector ? scope.querySelector('[data-rnp-cab]') : null;
        if (marked) return marked.getAttribute('data-rnp-cab') || '';
        if (scope.getAttribute) return scope.getAttribute('data-rnp-cab') || '';
        return '';
    }

    function _rnpMainRendered() {
        if (_cab && _paintedCab && _paintedCab !== _cab) return false;
        const body = document.getElementById('rnp-sheet-body');
        if (!body) return false;
        const domCab = body.getAttribute('data-rnp-cab') || _rnpDomCab();
        if (_cab && domCab && domCab !== _cab) return false;
        if (body.querySelector('.rnp-table-scroll, .rnp-summary-table, .rnp-head-wide, .rnp-article-panel')) return true;
        return false;
    }

    // Настоящие цифры в таблице: заказы или продажи больше нуля в клетках фактов. Строки плана (140, 155) и «ИТОГ» не считаем:
    // раньше по ним кэш из одних плановых цифр принимался за «данные» и размытие не включалось, а экран был пустым.
    const _RNP_REAL_METRICS = { orders_count: 1, sales_count: 1, orders_sum: 1, sales_sum: 1 };
    // Пока заказы и продажи уже пришли, а финансы, реклама и воронка ещё едут, их пустые ячейки это плашки с бликом, а не «0» и «—».
    const _RNP_CORE_KEYS = { orders_count: 1, sales_count: 1, orders_sum: 1, sales_sum: 1, spp_pct: 1, plan_fulfillment_pct: 1, price_disc: 1 };
    let _rnpLatePending = false;
    let _rnpGotFull = false; // полной загрузки ещё не было: переключили вид раньше цифр — плашки во всех пустых ячейках, а не нули
    // Деньги складываются из нескольких ответов (финотчёт, удержания, реклама, себестоимость). Пока пришла только часть, сумма неполная:
    // «К выводу» и прибыль мелькали завышенными. До конца загрузки здесь плашка, даже если что-то уже посчиталось.
    const _RNP_SUM_KEYS = { sales_net: 1, realization: 1, comm_after: 1, wb_commission: 1, comm_pct_real: 1, to_transfer: 1, to_transfer_unit: 1, delivery_sum: 1, other_disp: 1, tax_sum: 1, net_payout: 1, net_payout_unit: 1, log_per_unit: 1, profit: 1, profit_per_unit: 1, margin_pct: 1, roi_pct: 1, net_profit: 1 };
    function _rnpHasRealData(scope) {
        const cells = scope ? scope.querySelectorAll('.rnp-sheet-table td[data-rnp-metric]') : [];
        for (let i = 0; i < cells.length && i < 4000; i++) {
            const c = cells[i];
            if (_RNP_REAL_METRICS[c.getAttribute('data-rnp-metric')] && parseFloat(c.getAttribute('data-rnp-value')) > 0) return true;
        }
        return false;
    }
    const _RNP_REAL_RE = /data-rnp-value="(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)"[^>]*data-rnp-metric="(?:orders_count|sales_count|orders_sum|sales_sum)"/;
    function _markPaintedCab(scope) {
        _paintedCab = _cab || null;
        const body = (scope && scope.querySelector)
            ? (scope.id === 'rnp-sheet-body' ? scope : scope.querySelector('#rnp-sheet-body, .rnp-sheet-body'))
            : document.getElementById('rnp-sheet-body');
        if (body && _cab) body.setAttribute('data-rnp-cab', _cab);
        const ws = document.querySelector('#tab-rnp .rnp-workspace');
        if (ws && _cab) ws.setAttribute('data-rnp-cab', _cab);
    }

    function _activeNmKey(cab) {
        return 'rnp_active_nm_' + (cab || _cab || '');
    }

    function _readSavedActiveNm(cab) {
        try {
            return sessionStorage.getItem(_activeNmKey(cab)) || '';
        } catch (e) { return ''; }
    }

    function _writeSavedActiveNm() {
        try {
            const val = String(_activeNm);
            if (_cab) sessionStorage.setItem(_activeNmKey(_cab), val);
            sessionStorage.setItem('rnp_active_nm', val);
        } catch (e) {}
    }

    /** Набор колонок или артикулов на экране: другой набор рисуется целиком, а не правится по ячейкам. */
    function _lockGroup() { return _colView() ? _viewSelNow().join(',') : (_activeGroup || ''); }
    function _sheetLockKey(cal) {
        return [
            _activeNm == null ? '' : String(_activeNm),
            _lockGroup(),
            cal && cal.mode || '',
            cal && cal.days ? cal.days.length + '+' + _planAheadCols(cal).length : 0,
            cal && cal.weeks ? cal.weeks.length : 0,
            cal && cal.months ? cal.months.length : 0,
            _viewMonthKey(),
            _compareMonthKey || '',
            _sectionView || 'all',
            _notesVisible ? '1' : '0',
            _compareNm || '',
        ].join('|');
    }

    function _patchSubtree(dst, src) {
        if (!dst || !src) return;
        if (window.domMorph && typeof window.domMorph.patchNode === 'function') {
            window.domMorph.patchNode(dst, src);
            return;
        }
        if (src.dataset && src.dataset.rnpValue != null && dst.dataset) {
            dst.dataset.rnpValue = src.dataset.rnpValue;
        }
        if (dst.matches && dst.matches('.rnp-marquee-wrap, .rnp-head-wide-photos, .rnp-phone-hero-slides, .rnp-head-marquee, .rnp-test-card, .rnp-gallery-item')) {
            return;
        }
        if (dst.tagName === 'IMG') {
            const live = dst.getAttribute('src') || '';
            if (live && !/^data:image\/svg/i.test(live)) return;
            const next = src.getAttribute('src') || '';
            if (next && !live) dst.setAttribute('src', next);
            return;
        }
        if (dst.tagName === 'INPUT' || dst.tagName === 'SELECT' || dst.tagName === 'TEXTAREA') {
            if (document.activeElement === dst) return;
            const v = src.value != null ? src.value : src.getAttribute('value');
            if (v != null && dst.value !== String(v)) dst.value = v;
            return;
        }
        if (dst.classList && dst.classList.contains('rnp-spark-col')) {
            if (dst.innerHTML !== src.innerHTML) dst.innerHTML = src.innerHTML;
            return;
        }
        if (dst.tagName === 'polyline' || dst.tagName === 'path' || dst.tagName === 'circle') {
            ['points', 'd', 'cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width', 'opacity'].forEach(attr => {
                const v = src.getAttribute(attr);
                if (v != null) dst.setAttribute(attr, v);
                else if (dst.hasAttribute(attr)) dst.removeAttribute(attr);
            });
            return;
        }
        const keep = [];
        if (dst.classList) {
            if (dst.classList.contains('is-pinned')) keep.push('is-pinned');
            if (dst.classList.contains('rnp-cell-selected')) keep.push('rnp-cell-selected');
        }
        let nextClass = src.getAttribute('class') || '';
        keep.forEach(c => {
            if ((' ' + nextClass + ' ').indexOf(' ' + c + ' ') < 0) nextClass = (nextClass ? nextClass + ' ' : '') + c;
        });
        if ((dst.getAttribute('class') || '') !== nextClass) dst.setAttribute('class', nextClass);
        if (dst.children.length && dst.children.length === src.children.length) {
            for (let i = 0; i < dst.children.length; i++) _patchSubtree(dst.children[i], src.children[i]);
            return;
        }
        if (!dst.children.length && !src.children.length) {
            if (dst.textContent !== src.textContent) {
                const wow = window.NrWow;
                const tick = wow && dst.matches && dst.matches('.rnp-stock-donut-center b, .rnp-gs-money-val, .rnp-kpi b');
                if (tick) wow.tickText(dst, src.textContent);
                else dst.textContent = src.textContent;
            }
            return;
        }
        if (dst.querySelector && dst.querySelector('canvas, input, textarea, select, .rnp-marquee-wrap')) return;
        if (dst.innerHTML !== src.innerHTML) dst.innerHTML = src.innerHTML;
    }

    function _patchLockedSheet(body, nextHtml) {
        if (!body || !nextHtml) return false;
        const tmp = document.createElement('div');
        tmp.innerHTML = nextHtml;
        const liveTable = body.querySelector('.rnp-sheet-table, .rnp-summary-table');
        const nextTable = tmp.querySelector('.rnp-sheet-table, .rnp-summary-table');
        if (!liveTable || !nextTable) return false;
        const liveTbody = liveTable.tBodies[0];
        const nextTbody = nextTable.tBodies[0];
        if (!liveTbody || !nextTbody) return false;
        // Строка заметок добавляется/убирается в шапке — это новая структура, а не правка ячеек.
        if (liveTable.tHead && nextTable.tHead && liveTable.tHead.rows.length !== nextTable.tHead.rows.length) return false;
        // Раскрыли или свернули строку («Логистика ▸»): меняется только набор строк тела таблицы. Подменяем одно тело,
        // а шапку, фото и всё остальное на экране не трогаем, чтобы лист не «обновлялся».
        const sameHeadCols = !(liveTable.tHead && nextTable.tHead) || [...liveTable.tHead.rows].every((r, i) => r.cells.length === nextTable.tHead.rows[i].cells.length);
        if (liveTbody.rows.length !== nextTbody.rows.length) {
            if (!sameHeadCols || liveTbody.querySelector('tr.rnp-lazy-sec') || nextTbody.querySelector('tr.rnp-lazy-sec')) return false;
            liveTbody.innerHTML = nextTbody.innerHTML;
            const lh = liveTable.tHead, nh = nextTable.tHead;
            if (lh && nh) for (let i = 0; i < lh.rows.length; i++) { if (!lh.rows[i].classList.contains('rnp-head-panel')) _patchSubtree(lh.rows[i], nh.rows[i]); }
            return true;
        }
        // Число колонок должно совпасть во ВСЕХ строках и в шапке: у первой строки бывает одна «широкая» ячейка (colspan),
        // и тогда смена периода (например, до 14-го вместо 11-го) правила только цифры, а новые колонки не появлялись.
        for (let i = 0; i < liveTbody.rows.length; i++) if (liveTbody.rows[i].cells.length !== nextTbody.rows[i].cells.length) return false;
        if (liveTable.tHead && nextTable.tHead) for (let i = 0; i < liveTable.tHead.rows.length; i++) if (liveTable.tHead.rows[i].cells.length !== nextTable.tHead.rows[i].cells.length) return false;
        for (let i = 0; i < liveTbody.rows.length; i++) _patchSubtree(liveTbody.rows[i], nextTbody.rows[i]);
        const liveHead = liveTable.tHead;
        const nextHead = nextTable.tHead;
        if (liveHead && nextHead && liveHead.rows.length === nextHead.rows.length) {
            for (let i = 0; i < liveHead.rows.length; i++) {
                const liveRow = liveHead.rows[i];
                const nextRow = nextHead.rows[i];
                if (liveRow.classList.contains('rnp-head-panel')) {
                    const liveLeft = liveRow.querySelector('.rnp-head-left');
                    const nextLeft = nextRow.querySelector('.rnp-head-left');
                    if (liveLeft && nextLeft) _patchSubtree(liveLeft, nextLeft);
                    continue;
                }
                _patchSubtree(liveRow, nextRow);
            }
        }
        [
            '.rnp-head-wide-info',
            '.rnp-head-wide-stocks',
            '.rnp-stock-scheme-wrap',
            '.rnp-kpi-block',
            '.rnp-kpi-sizes-row',
            '.rnp-kpi-grid',
            '.rnp-layout-info',
            '.rnp-phone-hero-donut',
            '.rnp-general-bar-metrics',
        ].forEach(sel => {
            const a = body.querySelector(sel);
            const b = tmp.querySelector(sel);
            if (a && b) _patchSubtree(a, b);
        });
        return true;
    }

    function _domSheetHint(body) {
        if (body.querySelector('.rnp-summary-table')) return 'summary';
        if (body.querySelector('.rnp-sheet-table--cabinet')) return 'general';
        const nmid = body.querySelector('.rnp-gs-nmid b');
        if (nmid) return String(nmid.textContent || '').trim();
        const wrap = body.querySelector('.rnp-stock-scheme-wrap[data-nm]');
        if (wrap) return String(wrap.getAttribute('data-nm') || '');
        return '';
    }

    function _sameLockedSheet(body, lock) {
        const prev = body.getAttribute('data-rnp-lock') || '';
        if (prev) return prev === lock;
        const hint = _domSheetHint(body);
        if (!hint) return false;
        if (hint === 'summary') return String(_activeNm) === 'summary';
        if (hint === 'general') return String(_activeNm) === 'general';
        return hint === String(_activeNm);
    }

    function _sameArticleSheet(body) {
        if (!body) return false;
        const cur = _activeNm == null ? '' : String(_activeNm);
        const lockParts = (body.getAttribute('data-rnp-lock') || '').split('|');
        const prev = lockParts[0];
        // Другая группа в «Общем» — это другой набор артикулов, шапку тоже надо перерисовать целиком.
        if (prev) return prev === cur && (lockParts[1] || '') === _lockGroup();
        return _sameLockedSheet(body, _sheetLockKey(_buildCalendar()));
    }

    function _swapSheetKeepPhotos(body, nextHtml) {
        if (!body || !nextHtml) return false;
        const keepSels = ['.rnp-head-wide-photos', '.rnp-head-marquee', '.rnp-phone-hero-slides', '.rnp-marquee-wrap'];
        if (!keepSels.some(sel => body.querySelector(sel))) return false;
        const tmp = document.createElement('div');
        tmp.innerHTML = nextHtml;
        let moved = 0;
        keepSels.forEach(sel => {
            const live = body.querySelector(sel);
            const next = tmp.querySelector(sel);
            if (live && next && live !== next) {
                next.replaceWith(live);
                moved++;
            }
        });
        if (!moved) return false;
        _preserveRnpScroll(() => {
            while (body.firstChild) body.removeChild(body.firstChild);
            while (tmp.firstChild) body.appendChild(tmp.firstChild);
        });
        return true;
    }

    function _paintSheetBody(body, nextHtml, cal) {
        const how = _paintSheetNow(body, nextHtml, cal);
        _openAtPlan(body);
        return how;
    }
    function _paintSheetNow(body, nextHtml, cal) {
        const lock = _sheetLockKey(cal);
        const hasTable = !!body.querySelector('.rnp-sheet-table, .rnp-summary-table');
        const hasPhotos = !!body.querySelector('.rnp-head-wide-photos, .rnp-head-marquee, .rnp-marquee-wrap, .rnp-phone-hero-slides, img[data-nmid]');
        const domCab = body.getAttribute('data-rnp-cab') || '';
        const ownSheet = !domCab || !_cab || domCab === _cab;
        // Сменили площадку: шапка с виджетами и таблица целиком из других данных, подправлять старое нельзя.
        const mpSame = (body.getAttribute('data-rnp-mp') || 'wb') === _mp();
        body.setAttribute('data-rnp-mp', _mp());
        const sameArticle = ownSheet && mpSame && _sameArticleSheet(body);
        if (sameArticle && hasTable && _patchLockedSheet(body, nextHtml)) {
            body.setAttribute('data-rnp-lock', lock);
            _markPaintedCab(body);
            return 'patch';
        }
        if (sameArticle && hasPhotos && _swapSheetKeepPhotos(body, nextHtml)) {
            body.setAttribute('data-rnp-lock', lock);
            _markPaintedCab(body);
            return 'patch';
        }
        _preserveRnpScroll(() => { body.innerHTML = nextHtml; });
        body.setAttribute('data-rnp-lock', lock);
        _markPaintedCab(body);
        return 'replace';
    }

    function _fillRnpChrome(active, opts) {
        const force = !!(opts && opts.force);
        const bar = document.getElementById('rnp-action-bar-wrap');
        const tabs = document.getElementById('rnp-sheet-tabs');
        const domCab = _rnpDomCab();
        // Вкладки «Общий» и «Общее по артикулам» есть всегда, поэтому наличие вкладок артикулов/групп проверяем отдельно:
        // иначе после смены кабинета панель оставалась без групп.
        const tabsFilled = !!(tabs && tabs.querySelector('.rnp-sheet-tab') && (!active.length || tabs.querySelector('.rnp-cat-group, .rnp-sheet-tab:not(.rnp-tab-general):not(.rnp-tab-byart):not(.rnp-tab-logi)')));
        const chromeReady = !!(bar && bar.querySelector('[data-bar-v="5"]') && tabsFilled);
        if (chromeReady && !force && (!domCab || !_cab || domCab === _cab)) {
            // Панель вкладок могла прийти из сохранённого снимка: названия групп и список артикулов в нём бывают старыми
            // (переименовали группу или выключили артикул, обновили страницу). Сверяем с актуальными и подменяем, если разошлись.
            const fresh = _renderTabsHTML(active, { lite: active.length > 40 });
            const sig = (root) => [...root.querySelectorAll('.rnp-cat-name, .rnp-sheet-tab')].map(e => e.classList.contains('rnp-cat-name') ? 'g:' + e.textContent.trim() : 't:' + (e.getAttribute('title') || '')).join('|');
            const tmp = document.createElement('div');
            tmp.innerHTML = fresh;
            if (tabs && sig(tmp) !== sig(tabs)) {
                const left = tabs.scrollLeft;
                tabs.innerHTML = fresh;
                tabs.scrollLeft = left;
            }
            _updateTabHighlight();
            return false;
        }
        if (bar) bar.innerHTML = _buildActionBar(active);
        if (tabs) tabs.innerHTML = _renderTabsHTML(active, { lite: active.length > 40 });
        return true;
    }

    function _rnpIdbOpen() {
        return new Promise((resolve, reject) => {
            const open = indexedDB.open('nr-rnp-lock', 1);
            open.onerror = () => reject(open.error);
            open.onupgradeneeded = ev => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains('shell')) db.createObjectStore('shell');
            };
            open.onsuccess = () => resolve(open.result);
        });
    }

    const _idbKey = (cab, mp) => cab + ((mp || _mp()) !== 'wb' ? '_' + (mp || _mp()) : '');
    function _rnpIdbPut(cab, html, mp) {
        if (!cab || !html) return;
        _rnpIdbOpen().then(db => {
            const tx = db.transaction('shell', 'readwrite');
            tx.objectStore('shell').put(html, _idbKey(cab, mp));
            tx.objectStore('shell').put(html, 'last');
        }).catch(() => {});
    }

    // Страница РНП собирает всё в #tab-rnp: переключатель страниц (.nrp-bar), каркас таблицы и панели «Товары», «Юнит», «Сезоны».
    // Снимок и каркас содержат только таблицу, поэтому меняем один .rnp-workspace, а не весь контейнер: иначе переключатель пропадал, а страница прыгала на 50px.
    function _setRnpWs(el, html) {
        try {
            const tpl = document.createElement('template');
            tpl.innerHTML = html;
            const nw = tpl.content.querySelector('.rnp-workspace'), old = el.querySelector('.rnp-workspace');
            if (nw && old && old.parentElement === el) { old.replaceWith(nw); return; }
            if (nw && !old && el.children.length) {
                const bar = el.querySelector(':scope > .nrp-bar');
                if (bar) { bar.after(nw); return; }
            }
        } catch (e) { /* ниже запасной путь */ }
        el.innerHTML = html;
    }

    function _restoreRnpIdb(el, cab) {
        if (!el || _rnpMainRendered() || !cab) return Promise.resolve(false);
        return new Promise(resolve => {
            let done = false;
            const finish = ok => { if (!done) { done = true; resolve(!!ok); } };
            setTimeout(() => finish(false), 180);
            _rnpIdbOpen().then(db => {
                if (!db.objectStoreNames.contains('shell')) return finish(false);
                const tx = db.transaction('shell', 'readonly');
                const req = tx.objectStore('shell').get(_idbKey(cab));
                req.onerror = () => finish(false);
                req.onsuccess = () => {
                    const html = req.result;
                    if (html && String(html).indexOf('rnp-workspace') >= 0 && _RNP_REAL_RE.test(String(html)) && _shellRngOk(html) && !_rnpMainRendered()) {
                        _setRnpWs(el, html);
                        finish(true);
                    } else finish(!!_rnpMainRendered());
                };
            }).catch(() => finish(false));
        });
    }

    function _bindRnpLockUnload() {
        if (window.__rnpLockUnload) return;
        window.__rnpLockUnload = true;
        const save = () => { try { _saveRnpChrome(); _saveRnpShellNow(); } catch (e) {} };
        window.addEventListener('pagehide', save);
        window.addEventListener('beforeunload', save);
    }

    function _rnpShellKey(cab, mp) {
        const m = mp || _mp();
        return 'rnp_shell_' + (cab || '') + (m !== 'wb' ? '_' + m : '');
    }

    // Шапка и вкладки РНП кэшируются (мгновенная отрисовка после обновления страницы). При смене разметки
    // старый кэш показывал прежние элементы (три списка сверху) даже после выкладки новой версии: поднимаем
    // версию, и устаревший кэш один раз стирается.
    const RNP_UI_VERSION = '6';
    (function _purgeStaleRnpShell() {
        try {
            if (localStorage.getItem('rnp_ui_ver') === RNP_UI_VERSION) return;
            [sessionStorage, localStorage].forEach(st => {
                Object.keys(st)
                    .filter(k => k === 'rnp_chrome' || k.indexOf('rnp_shell_') === 0)
                    .forEach(k => { try { st.removeItem(k); } catch (e) {} });
            });
            localStorage.setItem('rnp_ui_ver', RNP_UI_VERSION);
            if (window.indexedDB) indexedDB.deleteDatabase('nr-rnp-lock');
        } catch (e) { /* без кэша шапка просто нарисуется заново */ }
    })();

    function _storeRnpKey(key, val) {
        if (!key || val == null) return false;
        let ok = false;
        try { sessionStorage.setItem(key, val); ok = true; } catch (e) {
            try { sessionStorage.removeItem(key); sessionStorage.setItem(key, val); ok = true; } catch (e2) {}
        }
        try { localStorage.setItem(key, val); ok = true; } catch (e) {
            try {
                Object.keys(localStorage)
                    .filter(k => k.indexOf('rnp_shell_') === 0 && k !== key)
                    .forEach(k => { try { localStorage.removeItem(k); } catch (e2) {} });
                localStorage.setItem(key, val);
                ok = true;
            } catch (e2) {}
        }
        return ok;
    }

    function _readRnpKey(key) {
        if (!key) return '';
        try { return sessionStorage.getItem(key) || localStorage.getItem(key) || ''; } catch (e) { return ''; }
    }

    // Временные «затемнения» (смена артикула на телефоне, подгрузка) не должны попадать в сохранённый снимок:
    // иначе при следующем открытии экран восстанавливается приглушённым и никто это не снимает.
    function _stripTransientClasses(root) {
        const nodes = [root, ...root.querySelectorAll('.rnp-sheet-body--swap, .nr-stale')];
        nodes.forEach(n => { if (n && n.classList) n.classList.remove('rnp-sheet-body--swap', 'nr-stale'); });
    }

    function _compactRnpWorkspace(ws) {
        const clone = ws.cloneNode(true);
        _stripTransientClasses(clone);
        clone.querySelectorAll('.rnp-marquee-track').forEach(track => {
            const n = parseInt(track.dataset.baseCount || '6', 10) || 6;
            while (track.children.length > n) track.lastElementChild.remove();
        });
        clone.querySelectorAll('img').forEach(img => {
            img.removeAttribute('srcset');
            img.removeAttribute('sizes');
        });
        return clone.outerHTML;
    }

    function _saveRnpChrome() {
        const bar = document.getElementById('rnp-action-bar-wrap');
        const tabs = document.getElementById('rnp-sheet-tabs');
        if (!bar && !tabs) return;
        const payload = JSON.stringify({
            cab: _cab || _readRnpKey('rnp_shell_cab'),
            nm: _activeNm,
            bar: bar ? bar.innerHTML : '',
            tabs: tabs ? tabs.innerHTML : '',
        });
        _storeRnpKey('rnp_chrome', payload);
        if (_cab) _storeRnpKey('rnp_shell_cab', _cab);
        _bindRnpLockUnload();
    }

    // Снимок экрана (cloneNode+outerHTML+запись в хранилища) блокирует поток на сотни мс:
    // вызовы из рендера откладываем на простой и склеиваем в один; при закрытии страницы пишем сразу.
    let _shellSaveT = 0;
    function _saveRnpShell() {
        if (_shellSaveT) return;
        const run = () => { _shellSaveT = 0; try { _saveRnpShellNow(); } catch (e) {} };
        _shellSaveT = setTimeout(() => {
            if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 4000 });
            else run();
        }, 1500);
    }

    function _saveRnpShellNow(mpOverride) {
        const el = document.getElementById('tab-rnp');
        const ws = el?.querySelector('.rnp-workspace');
        if (!ws || !_cab) return;
        _bindRnpLockUnload();
        _saveRnpChrome();
        if (ws.querySelector('tr.rnp-lazy-sec')) return;
        if (!_rnpMainRendered()) return;
        // В кэш попадает только таблица с настоящими цифрами. Раньше при обновлении страницы во время загрузки
        // сохранялась таблица из одних нулей и потом показывалась первой («снова нули»).
        if (window._rnpLoadedForCabinet !== _cab) return;
        if (!_rnpHasRealData(ws)) return;
        _markPaintedCab(ws);
        try { ws.setAttribute('data-rng', _extRange ? _extRange.from + '|' + _extRange.to : ''); } catch (e) {}
        const html = _compactRnpWorkspace(ws);
        if (!html) return;
        _rnpIdbPut(_cab, html, mpOverride);
        let lsHtml = html;
        if (lsHtml.length > 900000) {
            const clone = ws.cloneNode(true);
            const body = clone.querySelector('#rnp-sheet-body, .rnp-sheet-body');
            if (body) body.innerHTML = body.innerHTML.slice(0, 400000);
            lsHtml = clone.outerHTML;
        }
        if (lsHtml.length > 1200000) return;
        _storeRnpKey(_rnpShellKey(_cab, mpOverride), lsHtml);
        _storeRnpKey('rnp_shell_cab', _cab);
    }

    function _applyRnpChrome(el) {
        let raw = _readRnpKey('rnp_chrome');
        if (!raw) return false;
        try {
            const p = JSON.parse(raw);
            if (!p || (p.cab && _cab && p.cab !== _cab)) return false;
            const bar = (el || document).querySelector('#rnp-action-bar-wrap');
            const tabs = (el || document).querySelector('#rnp-sheet-tabs');
            if (bar && p.bar) bar.innerHTML = p.bar;
            if (tabs && p.tabs) tabs.innerHTML = p.tabs;
            return !!(p.bar || p.tabs);
        } catch (e) { return false; }
    }

    // Снимок страницы нарисован за другой период (например ноябрь, а выбран октябрь): показывать его нельзя.
    function _shellRngOk(html) {
        if (!_extRange) return true;
        const m = /data-rng="([^"]*)"/.exec(String(html).slice(0, 600));
        return !m || !m[1] || m[1] === _extRange.from + '|' + _extRange.to;
    }
    function _restoreRnpShell(el, cab) {
        if (!el) return false;
        const want = cab || _cab || '';
        const domCab = _rnpDomCab(el);
        if (el.querySelector('.rnp-workspace') && _rnpMainRendered()
            && (!want || !domCab || domCab === want)) return true;
        const html = want ? _readRnpKey(_rnpShellKey(want)) : '';
        // Старый снимок без настоящих цифр (одни нули и план) не показываем: он давал пустой экран без размытия
        if (html && html.indexOf('rnp-workspace') >= 0 && _RNP_REAL_RE.test(html) && _shellRngOk(html)) {
            _setRnpWs(el, html);
            _stripTransientClasses(el);
            return !!el.querySelector('.rnp-workspace');
        }
        if (!el.querySelector('.rnp-workspace') || (domCab && want && domCab !== want)) {
            _setRnpWs(el, _workspaceChromeHtml([]));
        }
        return _applyRnpChrome(el);
    }

    function _workspaceChromeHtml(active) {
        const list = active || [];
        return `<div class="rnp-workspace">
          <div id="rnp-action-bar-wrap">${list.length ? _buildActionBar(list) : '<div class="rnp-action-bar"></div>'}</div>
          <div class="rnp-sheet-tabs" id="rnp-sheet-tabs">${list.length ? _renderTabsHTML(list, { lite: list.length > 40 }) : ''}</div>
          <div class="rnp-sheet-body" id="rnp-sheet-body"></div>
        </div>`;
    }

    let _staleRetries = 0;
    function _abandonStaleMain(renderId, snapReq, snapCab) {
        if (renderId === _mainRenderGen && !_isStaleLoad(snapReq, snapCab)) {
            _staleRetries = 0;
            return false;
        }
        // Нас обогнал более новый рендер — он и дорисует, не плодим ещё один.
        if (renderId !== _mainRenderGen) return true;
        if (_rnpMainRendered()) return true;
        if (_staleRetries >= 3) return true;
        _staleRetries++;
        setTimeout(function () {
            if (_rnpMainRendered()) return;
            const tab = document.getElementById('tab-rnp');
            if (!tab || !tab.classList.contains('active')) return;
            if (typeof window.bootRnpTab === 'function') window.bootRnpTab(true);
        }, 150);
        return true;
    }

    function _rnpIsLoading() {
        const el = document.getElementById('tab-rnp');
        if (!el) return false;
        const text = el.textContent || '';
        if (text.includes('Инициализация РНП') || text.includes('Загрузка РНП') || text.includes('Загрузка артикулов') || text.includes('Загрузка данных')) return true;
        const body = document.getElementById('rnp-sheet-body');
        if (!body) return false;
        return !!body.querySelector('.rnp-workspace') && !_rnpMainRendered()
            && !body.querySelector('.rnp-action-btn');
    }

    // Загрузка РНП с понятным прогрессом (NrLoader живёт в nr-skeleton.js): полоса сверху + карточка с шагами.
    const RNP_LOAD_STEPS = ['Артикулы и фото', 'Заказы и продажи', 'Финансы, остатки и поставки', 'Итоги и таблица'];
    // Первый заход: пока артикулы и заказы едут, вместо пустого белого экрана сразу видна заготовка таблицы.
    function _showFirstSkeleton() {
        const tab = document.getElementById('tab-rnp');
        if (!tab || tab.querySelector('.rnp-first-skel')) return;
        // заготовка встаёт в пустое тело таблицы, а если каркаса ещё нет, в саму вкладку
        const body = tab.querySelector('#rnp-sheet-body');
        const el = body || tab;
        if (body ? body.children.length : tab.querySelector('.rnp-workspace')) return;
        const row = (w) => `<div class="rnp-fs-row"><i class="rnp-fs-l"></i>${'<i class="rnp-fs-c"></i>'.repeat(w)}</div>`;
        // Пока РНП грузится, в центре логотип и «Загрузка…» (владелец, 10 декабря 2026), а не пустой экран.
        el.insertAdjacentHTML('afterbegin', '<div class="rnp-first-skel" aria-busy="true" aria-label="Загружаем РНП">' + (window.NrSk ? window.NrSk.rnp() : '') + '</div>');
    }
    async function _renderMain() {
        const L = window.NrLoader, silent = _rnpMainRendered();
        // Карточка «Загружаем РНП» нужна только в самый первый раз (нет сохранённых цифр). Если на устройстве есть снимок,
        // экран рисуется из него сразу, а свежее подтягивается в фоне без карточки; даём снимку 450 мс, чтобы встать на место.
        let loaderOn = false, finished = false;
        const loaderTimer = (L && !silent) ? setTimeout(() => {
            if (finished || document.documentElement.getAttribute('data-nr-rv') || !document.querySelector('#tab-rnp.active')) return;   // открыта другая страница, РНП догружается в фоне
            try { const ws = document.querySelector('#tab-rnp .rnp-workspace'); if (ws && _rnpHasRealData(ws)) return; } catch (e) {}
            L.begin('rnp', 'Загружаем РНП', RNP_LOAD_STEPS); loaderOn = true;
        }, 450) : 0;
        if (!silent) _showFirstSkeleton();
        _startFirstBusy();
        const busyEnd = window._rnpBusyEnd;
        try { return await _renderMainImpl(); } finally {
            finished = true; clearTimeout(loaderTimer);
            if (L && loaderOn) L.end('rnp');
            const hadSkel = document.querySelector('#tab-rnp .rnp-first-skel');
            document.querySelectorAll('#tab-rnp .rnp-first-skel').forEach((n) => n.remove());
            if (hadSkel && window.NrSk) { const ws = document.querySelector('#tab-rnp .rnp-workspace'); if (ws) window.NrSk.reveal(ws); }
            // если дозагрузка воронки взяла снятие размытия на себя, оно снимется там; иначе снимаем сейчас
            if (busyEnd && !window._rnpBusyLate) _endFirstBusy();
        }
    }
    // Первый заход в кабинет: цифры размыты с первой миллисекунды и до конца догрузки, а не после того, как уже мелькнули.
    function _startFirstBusy() {
        if (window._rnpBusyEnd || window._rnpLoadedForCabinet === _cab || !window.NrBusy) return;
        // Свежие цифры на экране из кэша уже есть: показываем их сразу, догрузка идёт в фоне без размытия.
        try {
            const ws = document.querySelector('#tab-rnp .rnp-workspace');
            if (ws && _cab && (!_paintedCab || _paintedCab === _cab) && _rnpHasRealData(ws)) return;
            if (_cab && _RNP_REAL_RE.test(String(_readRnpKey(_rnpShellKey(_cab)) || ''))) return;
        } catch (e) {}
        window._rnpBusyLate = false;
        window.NrBusy.run(new Promise((r) => { window._rnpBusyEnd = r; }));
    }
    function _endFirstBusy() { const r = window._rnpBusyEnd; window._rnpBusyEnd = null; if (r) r(); }
    async function _renderMainImpl() {
        await Promise.resolve();
        const el = document.getElementById('tab-rnp');
        if (!el) return;
        const wantCab = _cab;
        if (!wantCab || wantCab !== (window.currentCabinetId || wantCab)) return;

        if (!el.querySelector('.rnp-workspace') || !_rnpMainRendered()) _restoreRnpShell(el, wantCab);
        if (!_rnpMainRendered()) await _restoreRnpIdb(el, wantCab);
        if (_cab !== wantCab || wantCab !== (window.currentCabinetId || wantCab)) return;

        if (_initInflight && !_cabArticles().length) {
            await Promise.race([
                _initInflight,
                new Promise(r => setTimeout(r, 20000)),
            ]);
        }
        if (_cab !== wantCab || wantCab !== (window.currentCabinetId || wantCab)) return;
        // Артикулы ещё от другого кабинета (или не загружены) — дочитываем сами,
        // а не рисуем чужие.
        if (_articlesCab !== _cab && _db && _cab) {
            const cab = _cab;
            await _loadArticles(cab);
            if (_cab !== cab) return;
        }

        const active = _rnpVisibleArticles();

        if (!active.length) {
            const domCab = _rnpDomCab(el);
            if (el.querySelector('.rnp-workspace') && _rnpMainRendered() && (!domCab || domCab === _cab)) return;
            if (_articlesErr === _cab && !_cabArticles().length) {
                const eb = document.getElementById('rnp-sheet-body');
                if (eb) eb.innerHTML = window.NrUi ? NrUi.failHtml('rnp-arts', () => openMain(true)) : 'Не удалось загрузить';
                document.querySelectorAll('#rnp-sheet-tabs .nrs-wrap, #rnp-sheet-tabs .nrs').forEach((x) => x.remove());
                return;
            }
            const total = _cabArticles().length;
            const hint = total === 0
                ? 'Артикулы ещё не подтянуты. Нажмите «Из заказов» или дождитесь автозагрузки после обновления дашборда.'
                : `В базе ${total} арт., но ни один не активен. Нажмите «Включить все» для активации товаров.`;
            const body = document.getElementById('rnp-sheet-body');
            if (body) {
                body.innerHTML = `
            <div class="p-10 text-center">
              <h3 class="text-lg font-bold mb-2" style="color:var(--text-primary)">Нет активных артикулов</h3>
              <p class="text-sm mb-5" style="color:var(--text-muted)">${hint}</p>
              <div class="flex flex-wrap gap-2 justify-center">
                <button onclick="RNP.syncArts().then(() => RNP.openMain())" class="px-5 py-2.5 rounded-xl text-sm font-bold"
                  style="background:var(--surface);border:1px solid var(--border);color:var(--text-secondary)">Из заказов</button>
                <button onclick="RNP.enableAll(true).then(() => RNP.openMain())" class="px-5 py-2.5 rounded-xl text-sm font-bold"
                  style="background:var(--accent-gradient);color:#fff">Включить все</button>
                <button onclick="RNP.openSettings()" class="px-5 py-2.5 rounded-xl text-sm font-bold"
                  style="background:var(--accent-soft);border:1px solid var(--accent-border);color:var(--accent)">Настройки РНП</button>
              </div>
            </div>`;
            }
            // Товаров нет: плашки на месте фото больше не «грузятся», полоса пустеет, высота остаётся
            document.querySelectorAll('#rnp-sheet-tabs .nrs-wrap, #rnp-sheet-tabs .nrs').forEach((x) => x.remove());
            return;
        }

        if (!_activeNm || (_activeNm !== SUMMARY_TAB && _activeNm !== GENERAL_TAB && _activeNm !== BYART_TAB && _activeNm !== LOGI_TAB && !active.find(a => a.nm_id == _activeNm))) {
            try {
                const lastTab = sessionStorage.getItem('rnp_active_nm');
                // «Общее по артикулам» остаётся при обновлении страницы и смене кабинета.
                const saved = (lastTab === BYART_TAB || lastTab === LOGI_TAB) ? lastTab : (_readSavedActiveNm(wantCab) || lastTab);
                if (saved === BYART_TAB) _activeNm = BYART_TAB;
                else if (saved === LOGI_TAB) _activeNm = LOGI_TAB;
                else if (saved === GENERAL_TAB || saved === 'general') _activeNm = GENERAL_TAB;
                else if (active.find(a => a.nm_id == saved)) _activeNm = Number(saved);
                // По умолчанию всегда «Общий» (раньше большие кабинеты открывались на первом артикуле).
                else _activeNm = GENERAL_TAB;
                if (_activeNm !== GENERAL_TAB && _activeNm !== BYART_TAB && _activeNm !== LOGI_TAB) _activeNm = Number(_activeNm);
            } catch (e) { _activeNm = GENERAL_TAB; }
            try { const sv = localStorage.getItem(_selKey()); if (_activeNm === GENERAL_TAB && _isSel(sv)) _activeGroup = sv; } catch (e) { /* без памяти */ }
        }

        _sectionView = 'all'; // выбор секций убран из интерфейса
        try { _notesVisible = localStorage.getItem('rnp_notes_visible') === '1'; } catch (e) { _notesVisible = false; }
        try { _editMode = sessionStorage.getItem('rnp_edit_mode') === '1'; } catch (e) {}
        _bindCatDnd();
        try { _strategyTab = parseInt(localStorage.getItem('rnp_strategy_tab') || '0', 10) || 0; } catch (e) {}
        _planPeriod = 'week'; // «План → месяц» убран из интерфейса, период — датами в шапке
        _refMonthKey = null;
        try {
            const cm = localStorage.getItem('rnp_compare_month') || '';
            _compareMonthKey = cm && cm < _viewMonthKey() ? cm : null;
        } catch (e) { _compareMonthKey = null; }
        _compareMonthMenuOpen = false;
        try {
            const gc = localStorage.getItem('rnp_gallery_collapsed');
            _galleryCollapsed = gc === null ? false : gc === '1';
        } catch (e) {}

        await _yieldMain();
        const keepWorkspace = !!el.querySelector('.rnp-workspace');
        if (!keepWorkspace) {
            _setRnpWs(el, _workspaceChromeHtml(active));
            await _yieldMain();
        } else {
            _fillRnpChrome(active);
        }
        _saveRnpChrome();

        const renderId = ++_mainRenderGen;
        const snapReq = _loadRequestId();
        const snapCab = _cab;
        const snapRange0 = _extRange ? _extRange.from + '|' + _extRange.to : '';
        // Первый заход в кабинет: пока догружаются итоги и воронка, цифры в таблице размыты (как при смене периода), а не нули.
        const firstLoad = window._rnpLoadedForCabinet !== _cab;
        _rnpLatePending = false;
        let lateDone = () => {};
        let loadOk = false;
        let loadErr = null;
        let fullSettled = Promise.resolve();
        let keepWhole = false; // на экране полные цифры, а новые ещё не пришли целиком: оставляем как есть, перерисует догрузка
        const startedAt = Date.now();
        try {
            window.NrLoader && window.NrLoader.step('rnp', 1);
            // Первую отрисовку не держим до тяжёлых итогов (финансы/реклама/FBS): таблица появляется,
            // как только пришли заказы, планы и остатки, остальное подставляется следом без перерисовки всего экрана.
            let coreDone; const corePromise = new Promise((r) => { coreDone = r; });
            const fullP = _loadRnpRetry({ onCore: () => coreDone('core') });
            const first = await Promise.race([corePromise, fullP.then((v) => ({ v }), (e) => ({ e }))]);
            if (first === 'core') {
                loadOk = true;
                if (firstLoad && window._rnpBusyEnd) { lateDone = _endFirstBusy; window._rnpBusyLate = true; }
                fullSettled = fullP.then(() => {}, () => {});
                // На экране уже стоят полные цифры этого же вида и периода (смотрим сейчас, а не в начале: их могла поставить соседняя загрузка): неполными их не заменяем, ждём остальное (не дольше 2,5 с)
                const sb = document.getElementById('rnp-sheet-body');
                const whole = document.querySelector('#tab-rnp .rnp-sheet-table') && sb && (sb.getAttribute('data-rnp-cab') || '') === _cab && (sb.getAttribute('data-rnp-mp') || 'wb') === _mp() && sb.getAttribute('data-rnp-lock') === _sheetLockKey(_buildCalendar());
                if (!whole) _rnpLatePending = true;
                const lateOff = () => { const was = _rnpLatePending || !_rnpGotFull; _rnpLatePending = false; _rnpGotFull = true; return was; };
                fullP.then((ok) => {
                    const was = lateOff();
                    if (_abandonStaleMain(renderId, snapReq, snapCab)) return;
                    if (!ok) { if (was) { _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null; _renderActiveTable(); } return; }
                    _cabinetColsCacheKey = ''; _cabinetColsCacheVal = null;
                    _renderActiveTable();
                }).catch((e) => { const was = lateOff(); console.warn('[RNP] догрузка итогов:', e.message || e); if (was) { try { _renderActiveTable(); } catch (e2) {} } });
                if (whole) { await Promise.race([fullSettled, new Promise((r) => setTimeout(r, 2500))]); keepWhole = !window._rnpLastLoadedAt || window._rnpLastLoadedAt < startedAt; }
            } else if (first.e) { throw first.e; } else { loadOk = first.v; }
            if (_abandonStaleMain(renderId, snapReq, snapCab)) return;
            if (loadOk === false) {
                // Период сменили во время загрузки: «нет данных» не показываем, таблицу дорисует загрузка нового периода
                if ((_extRange ? _extRange.from + '|' + _extRange.to : '') !== snapRange0) return;
                _setRnpSheetState('empty', 'Нет данных за выбранный период. Запустите синхронизацию на дашборде.');
                return;
            }
            if (active.length <= 60) {
                await _loadNotes(active.map(a => a.nm_id));
                if (_abandonStaleMain(renderId, snapReq, snapCab)) return;
            }
            _hydratePhotoCacheFromStorage();
            _hydratePhotoCacheFromArticles();
        } catch (e) {
            loadErr = e;
            console.error('[RNP] load:', e);
        }
        if (_abandonStaleMain(renderId, snapReq, snapCab)) return;
        if (loadErr) {
            _setRnpSheetState('error', loadErr.message || 'Ошибка загрузки РНП');
            return;
        }
        window.NrLoader && window.NrLoader.step('rnp', 2);
        if (!keepWhole) await _renderActiveTable();
        window.NrLoader && window.NrLoader.step('rnp', 3);
        window._rnpLoadedForCabinet = _cab;
        setTimeout(() => {
            if (renderId !== _mainRenderGen || _cab !== snapCab) { lateDone(); return; }
            // Если итоги ещё догружаются, дозагрузку воронки начинаем после них: иначе она рисует таблицу второй раз зря.
            fullSettled.then(() => {
                if (renderId !== _mainRenderGen || _cab !== snapCab) { lateDone(); return; }
                // Воронку живьём WB отдаёт до 12 с: готовые цифры под плашками столько не держим, она подставится следом
                Promise.race([Promise.resolve(_hydrateFunnelAfterPaint(snapCab, renderId)), new Promise((r) => setTimeout(r, 800))]).then(lateDone, lateDone);
            });
        }, 0);
        _applyResolvedPhotos();
        _preloadPhotosBackground(active).then(() => {
            if (renderId !== _mainRenderGen) return;
            _applyResolvedPhotos();
            _updateTabHighlight();
        });
        _updateEditModeBtn();
        _saveRnpShell();
    }

    // Телефон: пока палец ведёт прокрутку, лист не перерисовываем (фоновое обновление цифр дёргало бы кадры): перерисуем сразу после остановки.
    let _scrollBusyAt = 0, _scrollDeferTimer = 0;
    function _bindScrollBusy() {
        if (_bindScrollBusy.done || typeof document === 'undefined') return;
        _bindScrollBusy.done = true;
        let calm = 0;
        const mark = () => {
            _scrollBusyAt = Date.now();
            const de = document.documentElement; if (!de.classList.contains('rnp-scrolling')) de.classList.add('rnp-scrolling');
            clearTimeout(calm); calm = setTimeout(() => de.classList.remove('rnp-scrolling'), 200);
        };
        document.addEventListener('scroll', (e) => { if (e.target && e.target.id === 'rnp-sheet-body') mark(); }, { passive: true, capture: true });
        document.addEventListener('touchmove', (e) => { if (e.target && e.target.closest && e.target.closest('#rnp-sheet-body')) mark(); }, { passive: true, capture: true });
    }
    // ─── «Логистика»: таблица по артикулам из финотчёта WB (rnp-logistics.js). Каркас стоит сразу, цифры из памяти устройства, свежие подставляются. ───
    const _logiMem = {};
    const _logiBusy = {};
    function _logiKey(per, ids) { return [_cab, _mp(), per.from, per.to, ids.length].join('|'); }
    // «Замер актив»: последний замер склада WB по артикулу (таблица wb_warehouse_measures). Показываем сразу из памяти, свежие подставляем.
    const _measMem = {}; // cabinet_id -> { nm_id -> { dims, litres, date } }
    const _num1 = (v) => String(Math.round(Number(v) * 10) / 10).replace('.', ',');
    function _measRead(cab) {
        if (_measMem[cab]) return _measMem[cab];
        try { const m = JSON.parse(localStorage.getItem('nr_rnp_meas_v1_' + cab) || 'null'); if (m) _measMem[cab] = m; } catch (e) { /* без памяти */ }
        return _measMem[cab] || null;
    }
    async function _measLoad(ids) {
        if (!_db || !_cab || !ids.length) return null;
        const cab = _cab;
        const { data, error } = await _db.from('wb_warehouse_measures').select('nm_id,length_cm,width_cm,height_cm,volume_l,measured_at').eq('cabinet_id', cab).in('nm_id', ids).order('measured_at', { ascending: false }).limit(3000);
        if (error) { console.warn('[RNP] замеры:', error.message || error); return null; }
        const map = {};
        (data || []).forEach((r) => {
            const nm = Number(r.nm_id);
            if (map[nm]) return; // первый в списке = самый свежий
            const d = String(r.measured_at || '').slice(0, 10).split('-');
            map[nm] = { dims: [r.length_cm, r.width_cm, r.height_cm].map(_num1).join('×'), litres: Number(r.volume_l), date: d.length === 3 ? d[2] + '.' + d[1] : '' };
        });
        _measMem[cab] = map;
        try { localStorage.setItem('nr_rnp_meas_v1_' + cab, JSON.stringify(map)); } catch (e) { /* нет места: без кэша */ }
        return map;
    }
    // Объём, который WB берёт в тариф, если замера нет: из цены доставки «К клиенту» (формула 46 + 14 × (л − 1), склад ×1,7, курс сома).
    function _impliedLitres(r) {
        const sold = Number(r && r.sold) || 0, d = Number(r && r.d_sale) || 0;
        if (sold <= 0 || d <= 0) return null;
        const v = 1 + (d / sold / 1.063 / 1.7 - 46) / 14;
        return v > 1 && v < 60 ? v : null;
    }
    function _logiPaint(body, active, cal, rows) {
        const L = window.NrRnpLogi, M = window.NrRnpMetrics;
        if (!L) return;
        _tariffInit();
        const byNm = {};
        (rows || []).forEach(r => { byNm[Number(r.nm_id)] = r; });
        const cols = [];
        const gAll = _groupByCategory(_viewArts(active));
        const sum = { sold: 0, cancels: 0, returns: 0, d_sale: 0, d_cancel: 0, d_back: 0 };
        const meas = _measRead(_cab) || {}, mpNow = _mp();
        gAll.forEach(([cat, list]) => list.forEach(a => {
            let lit = null;
            try { lit = M ? M.forArticle(a, _stockTotals(_stockCache[a.nm_id] || {}).wh, _tariff).litres : null; } catch (e) { lit = null; }
            const r = byNm[Number(a.nm_id)];
            if (r) Object.keys(sum).forEach(k => { sum[k] += Number(r[k]) || 0; });
            const dimsTxt = [a.dim_l_cm, a.dim_w_cm, a.dim_h_cm].every(v => Number(v) > 0) ? [a.dim_l_cm, a.dim_w_cm, a.dim_h_cm].map(_num1).join('×') : null;
            const z = meas[Number(a.nm_id)] || null;
            const extra = { dims: dimsTxt, zam: z, implied: z ? null : _impliedLitres(r), na: mpNow === 'ozon' };
            cols.push({ a, cat, cell: rows ? L.calc(r || {}, lit, extra) : null });
        }));
// Подсветка та же, что в «По артикулам»: тот же расчёт, стиль и пороги из настроек РНП
        const tone = (key, dir, vals) => {
            const rule = _heat.mode === 'thr' ? _heatRule(key) : null;
            const f = _heatSeriesTones(vals.filter(v => Number.isFinite(v) && v !== 0), dir);
            return (i) => { const v = vals[i]; if (!Number.isFinite(v) || v === 0 || !(f || rule)) return null; const t = f ? f(v) : { k: 0, a: 0, role: '' }; if (rule) t.role = _heatByRule(rule, v); return _heatCellAttrs(t); };
        };
        const inner = `<div class="rnp-table-scroll rnp-byart-wrap" id="rnp-table-wrap">${L.tableHTML({ cols, skel: !rows, total: rows ? L.calc(sum, null, null) : null, tone, fit: _fitNum, cls: _sheetTableClass(' rnp-sheet-table--cabinet rnp-sheet-table--no-notes'), style: _sheetVarsStyle(cal), imgHtml: a => _imgHtml(a, 'rnp-byart-img', 'c246x328'), label: a => _sellerArticle(a) })}</div>`;
        const painted = _paintSheetBody(body, inner, cal);
        _markPaintedCab(body);
        _applyResolvedPhotos(body);
        _updateTabHighlight();
        return painted;
    }
    async function _renderLogi(body, active, cal) {
        _hydratePhotoCacheFromStorage();
        _hydratePhotoCacheFromArticles();
        const per = _ghPeriod(cal);
        const ids = active.map(a => Number(a.nm_id));
        const mp = _mp();
        const keyOf = () => _logiKey(_ghPeriod(_buildCalendar()), _rnpVisibleArticles().map(a => Number(a.nm_id))) + '|' + _mp();
        const key = _logiKey(per, ids) + '|' + mp;
        let rows = _logiMem[key] || null;
        if (!rows) { try { rows = JSON.parse(localStorage.getItem('nr_rnp_logi_v2_' + key) || 'null'); if (rows) _logiMem[key] = rows; } catch (e) { rows = null; } }
        const painted = _logiPaint(body, active, cal, rows);
        if (painted === 'replace') await _yieldMain();
        if (!per.from || !_db || _logiBusy[key]) return;
        _logiBusy[key] = true;
        // Замеры склада грузим параллельно с финотчётом и подставляем без перерисовки каркаса
        const measP = mp !== 'ozon' ? _measLoad(ids).catch(() => null) : Promise.resolve(null);
        measP.then((m) => {
            const nb = document.getElementById('rnp-sheet-body');
            if (m && _activeNm === LOGI_TAB && nb && key === keyOf() && _logiMem[key]) _logiPaint(nb, _rnpVisibleArticles(), _buildCalendar(), _logiMem[key]);
        });
        try {
            const jobs = [];
            // WB: отчёт реализации; Ozon: начисления по отправлениям (обе функции отдают одни и те же поля).
            if (mp !== 'ozon') jobs.push(_db.rpc('rnp_logistics_by_art', { p_cabinet: _cab, p_from: per.from, p_to: per.to, p_nm_ids: ids }));
            if (mp !== 'wb') jobs.push(_db.rpc('ozon_logistics_by_art', { p_cabinet: _cab, p_from: per.from, p_to: per.to }));
            const res = await Promise.all(jobs);
            let fresh = [];
            for (const r of res) {
                if (r && r.error) { console.warn('[RNP] логистика:', r.error.message || r.error); return; }
                fresh = fresh.concat((r && r.data) || []);
            }
            _logiMem[key] = fresh;
            try { localStorage.setItem('nr_rnp_logi_v2_' + key, JSON.stringify(fresh)); } catch (e) { /* нет места: без кэша */ }
            const nowBody = document.getElementById('rnp-sheet-body');
            if (_activeNm === LOGI_TAB && nowBody && key === keyOf()) {
                _logiPaint(nowBody, _rnpVisibleArticles(), _buildCalendar(), fresh);
            }
        } catch (e) { console.warn('[RNP] логистика:', e); }
        finally { _logiBusy[key] = false; }
    }

    async function _renderActiveTable() {
        _opxLoad();
        const body = document.getElementById('rnp-sheet-body');
        if (!body) return;
        _bindScrollBusy();
        if (_isPhone() && Date.now() - _scrollBusyAt < 180) {
            clearTimeout(_scrollDeferTimer);
            _scrollDeferTimer = setTimeout(() => { _renderActiveTable(); }, 220);
            return;
        }
        _hydratePhotoCacheFromStorage();
        _hydratePhotoCacheFromArticles();
        _hydratePhotoCacheFromDom();
        _ensureActiveVisible();
        // Телефон: только по артикулам. «Общий», «Общее по артикулам» и «Σ Общее» считают весь кабинет и слишком тяжёлые.
        if (_isPhone() && (_activeNm === BYART_TAB || _activeNm === SUMMARY_TAB)) {
            const first = _rnpVisibleArticles()[0];
            if (first) { _activeNm = Number(first.nm_id); _activeGroup = null; _writeSavedActiveNm(); _updateTabHighlight(); }
        }
        const active = _rnpVisibleArticles();
        const cal = _buildCalendar();

        if (_activeNm === SUMMARY_TAB) {
            const existingTbody = body.querySelector('.rnp-summary-table > tbody');
            if (existingTbody) {
                _preserveRnpScroll(() => {
                    _domMorph().morphList(existingTbody, _buildSummaryRowsHTML(active, cal), 'data-key');
                });
            } else if (active.length > 50) {
                body.innerHTML = `<div class="rnp-table-scroll" style="padding:8px">
                  <table class="rnp-summary-table">
                    <thead><tr>
                      <th></th><th></th><th style="text-align:left">Товар</th><th>nmId</th>
                      <th>Заказы</th><th>План%</th><th>Прибыль</th><th>Маржа</th><th>ДРР</th><th>Остаток</th><th>Алерты</th>
                    </tr></thead>
                    <tbody id="rnp-summary-tbody"></tbody>
                  </table>
                  <p style="font-size:10px;color:var(--text-muted);margin-top:8px">Клик по строке → открыть артикул · Клик по группе → свернуть/развернуть</p>
                </div>`;
                const tbody = document.getElementById('rnp-summary-tbody');
                const rowParts = _groupByCategory(active).map(([cat, list]) => {
                    const collapsed = _isCatCollapsed(cat);
                    const catEsc = cat.replace(/'/g, "\\'");
                    const catKey = 'cat-' + cat.replace(/"/g, '&quot;');
                    const headerRow = `<tr class="rnp-summary-cat-row${collapsed ? ' collapsed' : ''}" data-key="${catKey}" onclick="RNP.toggleCategory('${catEsc}')">
                      <td colspan="11">
                        <span class="rnp-cat-arrow">${collapsed ? '▸' : '▾'}</span>
                        <span class="rnp-cat-name">${cat.replace(/</g, '&lt;')}</span>
                        <span class="rnp-cat-count">${list.length}</span>
                      </td>
                    </tr>`;
                    const dataRows = collapsed ? '' : list.map(a => _summaryRowHtml(a, cal)).join('');
                    return headerRow + dataRows;
                });
                const CHUNK = 8;
                for (let i = 0; i < rowParts.length; i += CHUNK) {
                    tbody.insertAdjacentHTML('beforeend', rowParts.slice(i, i + CHUNK).join(''));
                    if (i + CHUNK < rowParts.length) await _yieldMain();
                }
            } else {
                _paintSheetBody(body, _buildSummaryHTML(active, cal), cal);
            }
            body.setAttribute('data-rnp-lock', _sheetLockKey(cal));
            _markPaintedCab(body);
            _applyResolvedPhotos(body);
            _updateTabHighlight();
            _saveRnpShell();
            return;
        }

        if (_activeNm === LOGI_TAB) { await _renderLogi(body, active, cal); return; }

        if (_activeNm === BYART_TAB) {
            _hydratePhotoCacheFromStorage();
            _hydratePhotoCacheFromArticles();
            _cancelLazyFill();
            // Первая отрисовка: только видимые строки, остальные следом (188 артикулов × 55 строк держали экран 300 мс)
            _lazyRowsOn = !(body.querySelector('.rnp-byart') && _sameArticleSheet(body)) || !!body.querySelector('tr.rnp-lazy-sec');
            let nextInner;
            try { nextInner = `
          <div class="rnp-table-scroll rnp-byart-wrap" id="rnp-table-wrap">${_buildByArtTableHTML(_viewArts(active), cal)}</div>`; } finally { _lazyRowsOn = false; }
            const lazyNow = _lazyPending;
            await _yieldMain(); // расчёт и вставка в разных кадрах
            if (_activeNm !== BYART_TAB) return;
            const painted = _paintSheetBody(body, nextInner, cal);
            if (lazyNow && body.querySelector('tr.rnp-lazy-sec')) _startLazyFill(body); else _lazyPending = null;
            if (painted === 'replace') await _yieldMain();
            _markPaintedCab(body);
            _applyResolvedPhotos(body);
            _updateTabHighlight();
            return;
        }

        if (_activeNm === GENERAL_TAB) {
            if (_notesGenMp !== _mp()) { delete _notesCache[-1]; _notesGenMp = _mp(); }
            if (_notesVisible && !_notesCache[-1]) { try { await _loadNotes([-1]); } catch (e) {} }
            _hydratePhotoCacheFromStorage();
            _hydratePhotoCacheFromArticles();
            _metricRowSeq = 0;
            const gActive = _activeGroup ? active.filter(a => _inGroup(a, _activeGroup)) : active;
            let nextInner;
            const seq = ++_genSeq, days = new Map();
            if (!_loading && gActive.length > 40 && !(_cabinetColsCacheVal && _colsMem.has(_colsKey(gActive, cal))) && !(await _warmDays(gActive, cal, days, seq))) return;
            _dayMemo = { active: gActive, map: days };
            if (cal.mode !== 'month') _buildCabinetCols(gActive, cal).forEach(c => { if (c.type === 'day') _dayMemo.map.set(c.date, c.data); });
            try { nextInner = `
          ${_buildGeneralTopBar(gActive, cal)}
          <div class="rnp-table-scroll" id="rnp-table-wrap">
            ${_buildGeneralTableHTML(gActive, cal)}
          </div>
          ${_selectionBarHTML()}`; } finally { _dayMemo = null; }
            const painted = _paintSheetBody(body, nextInner, cal);
            if (painted === 'replace') await _yieldMain();
            _updateTabHighlight();
            _applyResolvedPhotos(body);
            _afterTableRender();
            requestAnimationFrame(() => {
                _syncFrozenPane(body);
                if (painted === 'replace') { _refreshMarqueeBaseHtml(body); _bindMarqueeResize(body); }
                else _bindHeadPin(body);
                _syncMarqueeFill(body);
            });
            _preloadPhotosBackground(active).then(() => {
                _applyResolvedPhotos(body);
                _refreshMarqueeBaseHtml(body);
                _syncMarqueeFill(body);
            });
            _viewWarm();
            _saveRnpShell();
            return;
        }

        const art = _articles.find(a => a.nm_id == _activeNm);
        if (!art) return;

        if (_compareNm) {
            const art2 = _articles.find(a => a.nm_id == _compareNm);
            if (art2 && !_cachedPhotoUrl(art2, 1)) _ensurePhoto(art2).catch(() => {});
        }

        const rawData = _dataCache[art.nm_id] || {};
        const stockBySize = _stockCache[art.nm_id] || {};

        let topHTML = '';
        if (_compareNm && _compareNm !== art.nm_id) {
            const art2 = _articles.find(a => a.nm_id == _compareNm);
            if (art2) {
                const raw2 = _dataCache[art2.nm_id] || {};
                const stock2 = _stockCache[art2.nm_id] || {};
                const phoneCls = _isPhone() ? ' rnp-article-panel--phone' : (_isNarrow() ? ' rnp-article-panel--narrow' : '');
                topHTML = `<div class="rnp-article-panel rnp-compare-split${phoneCls}">
                  <div><div class="rnp-compare-label">A — ${_sellerArticle(art).substring(0, 24)}</div>${_buildKpiPanelHTML(art, stockBySize, rawData, cal)}</div>
                  <div><div class="rnp-compare-label">B — ${_sellerArticle(art2).substring(0, 24)}</div>${_buildKpiPanelHTML(art2, stock2, raw2, cal)}</div>
                </div>`;
            }
        } else if (_isPhone()) {
            topHTML = `<div class="rnp-article-panel rnp-article-panel--phone">${_buildKpiPanelHTML(art, stockBySize, rawData, cal)}</div>`;
        } else {
            topHTML = _buildWideHeadHTML(art, stockBySize, rawData, cal);
        }

        _metricRowSeq = 0;
        // Первая отрисовка артикула: строки ниже экрана — заглушки. Обновление уже нарисованного листа идёт целиком (патч).
        _cancelLazyFill();
        _lazyRowsOn = !(body.querySelector('.rnp-sheet-table') && _sameArticleSheet(body)) || !!body.querySelector('tr.rnp-lazy-sec');
        let tableHtml;
        const tableCal = _phoneTrimCal(cal);
        try { tableHtml = _buildTableHTML(art, stockBySize, rawData, tableCal); } finally { _lazyRowsOn = false; }
        if (tableCal._hiddenDays) tableHtml = `<div class="rnp-phone-trim">Показаны последние ${PHONE_DAYS} дн. · <a href="#" onclick="RNP.phoneAllDays();return false">весь период (${tableCal._hiddenDays + PHONE_DAYS} дн.)</a></div>` + tableHtml;
        const nextInner = `
          ${topHTML}
          <div class="rnp-table-scroll" id="rnp-table-wrap">
            ${tableHtml}
          </div>
          ${_selectionBarHTML()}`;
        const lazyNow = _lazyPending;
        const painted = _paintSheetBody(body, nextInner, cal);
        _bindAxisLock(body);
        if (lazyNow && body.querySelector('tr.rnp-lazy-sec')) _startLazyFill(body); else _lazyPending = null;

        _updateTabHighlight();
        _applyResolvedPhotos(body);
        _afterTableRender();
        if (painted === 'replace') {
            _refreshMarqueeBaseHtml(body);
            requestAnimationFrame(() => {
                _syncFrozenPane(body);
                _syncMarqueeFill(body);
                requestAnimationFrame(() => {
                    _syncFrozenPane(body);
                    _syncMarqueeFill(body);
                });
                _bindMarqueeResize(body);
            });
            _bindArticleSwipe(body);
        } else {
            requestAnimationFrame(() => {
                _syncMarqueeFill(body);
                _bindMarqueeResize(body);
                _bindHeadPin(body);
            });
        }
        _preloadGalleryPhotos(art.nm_id).then(() => {
            _applyResolvedPhotos(body);
            if (painted === 'replace') {
                _refreshMarqueeBaseHtml(body);
                _syncMarqueeFill(body);
            }
        }).catch(() => {});
        _preloadPhotos(_articles.filter(a => a.is_active)).then(() => {
            _applyResolvedPhotos(body);
            if (painted === 'replace') {
                _refreshMarqueeBaseHtml(body);
                _syncMarqueeFill(body);
            }
            _saveRnpShell();
        }).catch(() => {});
        _saveRnpShell();
    }

    function _refreshMarqueeBaseHtml(scope) {
        (scope || document).querySelectorAll('.rnp-marquee-track').forEach(track => {
            if (!track.dataset.baseCount) return;
            const n = parseInt(track.dataset.baseCount, 10);
            if (n > 0 && track.children.length >= n) {
                track.dataset.baseHtml = [...track.children].slice(0, n).map(c => c.outerHTML).join('');
            }
        });
    }

    function _bindMarqueeResize(root) {
        if (_marqueeRo) {
            _marqueeRo.disconnect();
            _marqueeRo = null;
        }
        if (_marqueeRoRaf) {
            cancelAnimationFrame(_marqueeRoRaf);
            _marqueeRoRaf = 0;
        }
        if (typeof ResizeObserver === 'undefined') return;
        const scope = root || document;
        const scroll = scope.querySelector('.rnp-table-scroll') || document.getElementById('rnp-table-wrap');
        const wide = scope.querySelector('.rnp-head-wide');
        if (!scroll && !wide) return;
        _marqueeRo = new ResizeObserver(() => {
            if (_marqueeSyncing) return;
            if (_marqueeRoRaf) return;
            _marqueeRoRaf = requestAnimationFrame(() => {
                _marqueeRoRaf = 0;
                _marqueeSyncing = true;
                try {
                    _syncFrozenPane(scope);
                    _syncMarqueeFill(scope);
                    _syncHeadPin(scope);
                } finally {
                    _marqueeSyncing = false;
                }
            });
        });
        if (scroll) _marqueeRo.observe(scroll);
        if (wide) _marqueeRo.observe(wide);
        _bindHeadPin(scope);
    }

    function _headPinPanel(scope) {
        const root = scope || document;
        return root.querySelector(':scope > .rnp-article-panel')
            || root.querySelector('.rnp-article-panel--wide, .rnp-article-panel--phone, .rnp-article-panel--narrow, .rnp-article-panel');
    }

    function _syncHeadPin(root) {
        const body = (root && root.id === 'rnp-sheet-body')
            ? root
            : ((root && root.querySelector) ? root.querySelector('#rnp-sheet-body') : null)
                || document.getElementById('rnp-sheet-body');
        if (!body) return;
        const panel = _headPinPanel(body);
        if (!panel) {
            _setCssVar(body, '--rnp-pin-h', '0px');
            const w0 = body.clientWidth;
            if (w0 > 0) _setCssVar(body, '--rnp-scroll-w', `${w0}px`);
            return;
        }
        const scrollW = body.clientWidth;
        if (scrollW > 0) _setCssVar(body, '--rnp-scroll-w', `${scrollW}px`);
        const pinned = body.scrollTop > 12;
        const changed = panel.classList.contains('is-pinned') !== pinned;
        if (changed) panel.classList.toggle('is-pinned', pinned);
        const applyH = () => {
            // offsetHeight, а не getBoundingClientRect: при масштабе страницы (zoom) тот даёт уже уменьшенные пиксели,
            // и строки шапки таблицы заезжали под закреплённую шапку артикула
            const h = panel.offsetHeight;
            if (h > 0) _setCssVar(body, '--rnp-pin-h', `${h}px`);
        };
        if (changed) {
            requestAnimationFrame(() => {
                _syncMarqueeFill(body);
                applyH();
            });
        } else {
            applyH();
        }
    }

    function _bindHeadPin(root) {
        const body = (root && root.id === 'rnp-sheet-body')
            ? root
            : ((root && root.querySelector) ? root.querySelector('#rnp-sheet-body') : null)
                || document.getElementById('rnp-sheet-body');
        if (!body) return;
        if (!body._rnpPinBound) {
            body._rnpPinBound = true;
            body.addEventListener('scroll', () => _syncHeadPin(body), { passive: true });
        }
        _syncHeadPin(body);
    }

    function _syncMarqueeFill(root) {
        const scope = root || document;
        _syncFrozenPane(scope);
        scope.querySelectorAll('.rnp-marquee-wrap').forEach(wrap => {
            const track = wrap.querySelector('.rnp-marquee-track');
            if (!track || !track.children.length) return;

            if (!track.dataset.baseCount) {
                track.dataset.baseCount = String(track.children.length);
                track.dataset.baseHtml = [...track.children].map(c => c.outerHTML).join('');
            }

            const isBottomGallery = wrap.classList.contains('rnp-general-gallery-marquee');
            const pin = wrap.closest('.rnp-head-marquee-pin');
            const photoCol = wrap.closest('.rnp-head-wide-photos');
            const layoutH = photoCol ? Math.round(photoCol.clientHeight || 0) : 0;
            // Высота галереи не зависит от закрепления шапки (раньше при прокрутке фото уменьшались до MARQUEE_PINNED_H).
            const capH = MARQUEE_CARD_MAX_H;
            const targetH = Math.max(56, Math.min(capH, layoutH > 0 ? layoutH : capH));
            if (pin && !isBottomGallery && photoCol) {
                if (pin.style.width !== '100%') pin.style.width = '100%';
                if (pin.style.maxWidth !== 'none') pin.style.maxWidth = 'none';
            }
            if (pin && !isBottomGallery) {
                const nextH = `${targetH}px`;
                const nextMax = `${capH}px`;
                if (pin.style.height !== nextH) pin.style.height = nextH;
                if (pin.style.maxHeight !== nextMax) pin.style.maxHeight = nextMax;
            }
            const gap = 3;
            let cardH = isBottomGallery
                ? 96
                : targetH;
            let cardW = Math.round(cardH * PHOTO_ASPECT_W);

            const baseCount = parseInt(track.dataset.baseCount, 10) || track.children.length;
            const oneSetHtml = track.dataset.baseHtml || '';
            const setW = baseCount * (cardW + gap) - gap;
            const viewW = isBottomGallery
                ? (wrap.clientWidth || 0)
                : (wrap.clientWidth || pin?.clientWidth || photoCol?.clientWidth || 0);
            if (viewW <= 0) return;
            const totalReps = Math.min(MARQUEE_REPS_MAX, Math.max(3, Math.ceil((viewW + setW) / Math.max(setW, 1))));

            if (oneSetHtml && track.children.length < baseCount * totalReps) {
                const missingSets = Math.ceil((baseCount * totalReps - track.children.length) / baseCount);
                track.insertAdjacentHTML('beforeend', oneSetHtml.repeat(missingSets));
                _applyResolvedPhotos(scope);
            }

            track.querySelectorAll('.rnp-test-card, .rnp-gallery-item').forEach(card => {
                const w = `${cardW}px`;
                const h = `${cardH}px`;
                if (card.style.width === w && card.style.height === h) return;
                card.style.flex = `0 0 ${cardW}px`;
                card.style.width = w;
                card.style.height = h;
                card.style.maxWidth = w;
                card.style.maxHeight = h;
                card.style.aspectRatio = '3 / 4';
            });

            track.style.setProperty('--rnp-marquee-reps', String(totalReps));
            const loopW = setW;
            if (loopW > 0) {
                const sec = Math.max(22, Math.min(48, loopW / 20));
                track.style.animationDuration = sec + 's';
            }
        });
    }

    // ─── Цена на WB: «Поднять» / «Снизить» из шапки артикула ──────────────────────────────────
    // Сумма — изменение цены со скидкой продавца (то, что видит покупатель до СПП). Цена до скидки
    // пересчитывается так, чтобы скидка осталась прежней. Применится у WB за несколько минут.
    let _priceCtx = null;
    const _money = (n) => (Math.round(Number(n) || 0)).toLocaleString('ru-RU').replace(/ /g, ' ');

    async function openPrice(nmId, dir, groupNms, groupLabel) {
        const art = _articles.find(a => a.nm_id == nmId);
        if (!art || !_callProxy) return;
        const up = dir > 0;
        const group = groupNms ? _articles.filter(a => groupNms.indexOf(Number(a.nm_id)) >= 0) : art.imt_id ? _articles.filter(a => a.is_active && Number(a.imt_id) === Number(art.imt_id)) : [art];
        // Цены прошлого открытия показываем сразу, свежие из WB подтягиваем в фоне (правило сайта: без «загрузки» на экране).
        const ckey = 'nr_rnp_pr_' + _cab;
        let cached = null;
        try { cached = JSON.parse(localStorage.getItem(ckey) || 'null'); } catch (_) { cached = null; }
        const ready = !!(cached && cached.p && group.every(a => cached.p[a.nm_id]));
        const body = _rnpModal(up ? 'Поднять цену' : 'Снизить цену', groupLabel || _sellerArticle(art), ready ? '' : '<div class="rnp-pr-load">Цены из WB…</div>');
        const ctx = { nm: nmId, dir: up ? 1 : -1, group, prices: ready ? cached.p : {}, amount: 1, all: !!groupNms, currency: ready ? cached.c : 'сом', spp: ready ? (cached.s || {}) : {} };
        _priceCtx = ctx;
        if (ready) _renderPrice();
        const ids = group.map(a => a.nm_id);
        try {
            const [res, spp] = await Promise.all([
                _callProxy('prices_get', { nmIds: ids }, _cab),
                // Цена покупателя с СПП берётся из последнего заказа (finishedPrice к priceWithDisc) — как в кабинете WB.
                (async () => {
                    const out = {};
                    try {
                        const { data: ord } = await _db.from('wb_orders').select('nm_id,data').eq('cabinet_id', _cab).in('nm_id', ids).order('order_date', { ascending: false }).limit(60);
                        (ord || []).forEach(o => {
                            if (out[o.nm_id]) return;
                            const pw = Number(o.data?.priceWithDisc) || 0, fp = Number(o.data?.finishedPrice) || 0;
                            if (pw > 0 && fp > 0 && fp <= pw) out[o.nm_id] = fp / pw;
                        });
                    } catch (e) { /* без СПП */ }
                    return out;
                })(),
            ]);
            if (_priceCtx !== ctx) return;
            const fresh = {};
            (res?.items || []).forEach(i => { fresh[i.nmID] = i; });
            const changed = JSON.stringify(fresh) !== JSON.stringify(ctx.prices);
            ctx.prices = fresh; ctx.currency = res?.currency || 'сом'; ctx.spp = spp;
            try { localStorage.setItem(ckey, JSON.stringify({ p: fresh, c: ctx.currency, s: spp })); } catch (_) { /* без кэша */ }
            if (!ctx.prices[nmId]) { if (!ready) body.innerHTML = '<div class="rnp-pr-err">WB не вернул цену этого артикула.</div>'; return; }
            if (!ready || changed) _renderPrice();
        } catch (e) {
            if (ready || _priceCtx !== ctx) return; // старые цены на экране остаются
            body.innerHTML = `<div class="rnp-pr-err">Не удалось получить цену из WB: ${_ghEsc(String(e?.message || e).slice(0, 200))}.<br>Для этого нужен токен WB с доступом к ценам. <button type="button" class="rnp-action-btn" onclick="RNP.openPrice(${nmId},${dir})">Повторить</button></div>`;
        }
    }

    function _priceRows() {
        const c = _priceCtx;
        const sign = c.dir;
        const list = c.all ? c.group : c.group.filter(a => a.nm_id == c.nm);
        return list.map(a => {
            const p = c.prices[a.nm_id];
            if (!p) return { a, skip: 'нет цены в WB' };
            if (p.editableSizePrice) return { a, skip: 'цены по размерам — меняйте в кабинете WB' };
            if (!(p.price > 0)) return { a, skip: 'в WB нет цены до скидки' };
            const d = Math.min(99, Math.max(0, p.discount || 0));
            const nowDisc = p.discounted || Math.round(p.price * (1 - d / 100));
            // Цена до скидки не трогаем — меняется только процент скидки продавца (в WB он целый).
            let nd = Math.round((1 - nowDisc * (1 + sign * c.amount / 100) / p.price) * 100);
            if (sign > 0) nd = Math.min(nd, d - 1); else nd = Math.max(nd, d + 1);
            if (nd < 0) return { a, skip: 'скидка уже 0% — выше цену не поднять, меняйте цену до скидки в WB' };
            if (nd > 99) return { a, skip: 'скидка станет больше 99%' };
            return { a, p, d, nowDisc, nd, newBase: p.price, newDisc: Math.round(p.price * (1 - nd / 100)) };
        });
    }

    function _priceMargin(art, row) {
        try {
            const cal = _buildCalendar();
            const k = _periodSummary(art, _dataCache[art.nm_id] || {}, cal) || {};
            const units = Number(k.sales_count) || 0;
            if (!units) return null;
            const per = (Number(k.profit) || 0) / units;
            const real = Number(k.realization) || 0;
            const trf = Number(k.to_transfer) || 0;
            const com = real > 0 && trf > 0 ? Math.min(0.5, Math.max(0, (real - trf) / real)) : 0.15;
            const delta = row.newDisc - row.nowDisc;
            return { now: per, next: per + delta * (1 - com), com: com * 100, cost: Number(art.cost_price) || 0 };
        } catch (e) { return null; }
    }

    function _renderPrice() {
        const c = _priceCtx;
        const host = document.querySelector('#rnp-modal .rnp-modal-body');
        if (!host || !c) return;
        const up = c.dir > 0, cur = c.currency, cls = up ? 'pos' : 'neg';
        const rows = _priceRows();
        const main = rows.find(r => r.a.nm_id == c.nm);
        const art = c.group.find(a => a.nm_id == c.nm);
        const ok = main && !main.skip;
        const mg = ok ? _priceMargin(art, main) : null;
        const low = ok && main.newDisc < (Number(art.cost_price) || 0);
        const ready = rows.some(r => !r.skip) && c.amount > 0;
        // Поле процента и галочка рисуются один раз: пересборка поля на каждую цифру сбрасывала курсор.
        if (!host.querySelector('#rnp-pr-hero')) {
            const chips = [1, 2, 5].map(v => `<button type="button" class="rnp-pr2-chip" data-v="${v}" onclick="RNP.priceAmount(${v},true)">${v}%</button>`).join('');
            host.innerHTML = `
          <div class="rnp-pr2">
            <div id="rnp-pr-hero" class="rnp-pr2-hero"></div>
            <div class="rnp-pr2-ctl">
              <button type="button" class="rnp-pr2-step" onclick="RNP.priceStep(-0.5)">−</button>
              <span class="rnp-pr2-inp"><input type="number" min="0.5" step="0.5" value="${c.amount}" oninput="RNP.priceAmount(this.value)"><i>%</i></span>
              <button type="button" class="rnp-pr2-step" onclick="RNP.priceStep(0.5)">+</button>
              <span class="rnp-pr2-chips">${chips}</span>
              <button type="button" class="rnp-pr-i" title="Как это работает" onclick="document.getElementById('rnp-pr-note').classList.toggle('open')">i</button>
            </div>
            <p class="rnp-pr-note" id="rnp-pr-note"></p>
            ${c.group.length > 1 ? `<label class="rnp-pr-all"><input type="checkbox" ${c.all ? 'checked' : ''} onchange="RNP.priceAll(this.checked)"> Применить ко всем цветам карточки WB (${c.group.length})</label>` : ''}
            <div id="rnp-pr-foot" class="rnp-pr2-foot"></div>
          </div>`;
        }
        host.querySelectorAll('.rnp-pr2-chip').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === Number(c.amount)));
        const sppK = ok && c.spp && c.spp[main.a.nm_id] || 0;
        const wallet = 0.97;
        const hero = host.querySelector('#rnp-pr-hero');
        hero.innerHTML = ok ? `
            <div class="rnp-pr2-cap">цена со скидкой продавца</div>
            <div class="rnp-pr2-big">${_money(main.nowDisc)} <span>→</span> <b class="${cls}">${_money(main.newDisc)}</b></div>
            ${sppK > 0 ? `<div class="rnp-pr2-spp"><span class="rnp-pr-spp"><span>СПП ${((1 - sppK) * 100).toFixed(1).replace('.', ',')}%</span> ${_money(main.nowDisc * sppK)} → <b class="${cls}">${_money(main.newDisc * sppK)}</b></span>
              <span class="rnp-pr2-site" title="Цена на сайте WB с оплатой WB-кошельком (−3%), оценка">на сайте ≈ ${_money(main.nowDisc * sppK * wallet)} → ${_money(main.newDisc * sppK * wallet)}</span></div>` : ''}`
            : `<div class="rnp-pr-err">${_ghEsc(main?.skip || 'Нет данных')}</div>`;
        const note = host.querySelector('#rnp-pr-note');
        if (note && ok) note.textContent = `Цена до скидки (${_money(main.p.price)}) не меняется — WB меняет цену через скидку продавца. Процент считается от цены со скидкой. Скидка в WB целая, поэтому реальный шаг может немного отличаться от ${c.amount}%. WB применит цену за несколько минут.`;
        const others = rows.filter(r => !r.skip && r.a.nm_id != c.nm);
        host.querySelector('#rnp-pr-foot').innerHTML = `
          ${low ? `<div class="rnp-pr-warn">Новая цена со скидкой ниже себестоимости (${_money(art.cost_price)} сом).</div>` : ''}
          ${others.length ? `<details class="rnp-pr2-more"><summary>Ещё ${others.length} арт.</summary>${others.map(r => `<div><span>${_ghEsc(_sellerArticle(r.a))}</span><b>${_money(r.nowDisc)} → <em class="${cls}">${_money(r.newDisc)}</em> (${r.d}% → ${r.nd}%)</b></div>`).join('')}</details>` : ''}
          <div class="rnp-pr2-bar">
            <div class="rnp-pr2-meta">${ok ? `Скидка ${main.d}% → ${main.nd}%` : ''}${mg ? `<br>Прибыль на 1 шт: ${_money(mg.now)} → <b class="${mg.next >= mg.now ? 'pos' : 'neg'}">${_money(mg.next)}</b> сом` : ''}</div>
            <button type="button" class="rnp-pr-send ${up ? 'up' : 'dn'}" ${ready ? '' : 'disabled'} onclick="RNP.priceSend()">${up ? 'Поднять' : 'Снизить'}</button>
          </div>`;
    }

    function priceAmount(v, setInput) {
        if (!_priceCtx) return;
        _priceCtx.amount = Math.max(0, Math.round((Number(v) || 0) * 10) / 10);
        if (setInput) { const i = document.querySelector('#rnp-modal .rnp-pr2-inp input'); if (i) i.value = _priceCtx.amount; }
        _renderPrice();
    }
    function priceStep(d) { if (_priceCtx) priceAmount(Math.max(0.5, (_priceCtx.amount || 0) + d), true); }
    function priceAll(on) { if (_priceCtx) { _priceCtx.all = !!on; _renderPrice(); } }

    async function priceSend() {
        const c = _priceCtx;
        if (!c) return;
        const up = c.dir > 0;
        const rows = _priceRows().filter(r => !r.skip);
        if (!rows.length || !(c.amount > 0)) return;
        const old = {};
        rows.forEach(r => { old[r.a.nm_id] = { price: r.p.price, discount: r.d, delta: r.newDisc - r.nowDisc }; });
        // Окно закрываем сразу, WB подтверждает в фоне; итог и «Повторить» приходят тостом.
        document.getElementById('rnp-modal')?.remove();
        const T = window.NrUi && window.NrUi.toast;
        const h = T ? window.NrUi.toast('info', 'Цена уходит в WB…', rows.length + ' арт.', { loading: true, key: 'rnp-price' }) : null;
        const say = (kind, title, text, opts) => { if (h && h.update && !opts) h.update(kind, title, text || ''); else if (T) window.NrUi.toast(kind, title, text || '', opts || {}); };
        (async () => {
            try {
                const priceParams = { items: rows.map(r => ({ nmID: r.a.nm_id, price: r.newBase, discount: r.nd })), old };
                const res = window.NrPriceSend ? await window.NrPriceSend(_cab, priceParams) : await _callProxy('prices_set', priceParams, _cab);
                if (res && res.error) throw new Error(res.error);
                let status = '';
                if (res?.uploadId) {
                    for (let i = 0; i < 4 && !status; i++) {
                        await new Promise(r => setTimeout(r, 2500));
                        try {
                            const st = await _callProxy('prices_status', { uploadId: res.uploadId }, _cab);
                            if (st?.status === 3) status = 'ok';
                            else if (st?.status === 5 || st?.status === 6) status = 'err:' + (st.errors || []).map(e => `${e.nmID}: ${e.text}`).join('; ');
                        } catch (e) {}
                    }
                }
                if (status.startsWith('err:')) say('error', 'WB принял, но есть ошибки', status.slice(4) || 'см. кабинет WB');
                else say('success', status === 'ok' ? 'Цена применена' : 'Отправлено в WB', status === 'ok' ? rows.length + ' арт.' : 'Обработка у WB идёт, цена появится через пару минут.');
                try { localStorage.removeItem('nr_rnp_pr_' + _cab); } catch (_) { /* нет памяти */ }
                // Заметка за сегодня — иначе в «Заметках по дням» не видно, что и почему поменялось. Не пишем за артикулы с ошибкой.
                const failed = new Set();
                if (status.startsWith('err:')) status.slice(4).split('; ').forEach(s => { const id = Number(s.split(':')[0]); if (id) failed.add(id); });
                const today = _wbTodayStr();
                rows.forEach(r => {
                    if (failed.has(r.a.nm_id)) return;
                    const text = (up ? 'Цена поднята' : 'Цена снижена') + ': ' + r.nowDisc + '→' + r.newDisc + ' сом (' + r.d + '%→' + r.nd + '%)';
                    saveNote(r.a.nm_id, today, text.slice(0, 100)).catch(() => {});
                });
            } catch (e) {
                if (T) window.NrUi.toast('error', 'Цена не поменялась', String(e?.message || 'WB не принял запрос.').slice(0, 160), { key: 'rnp-price', action: { label: 'Повторить', onClick: () => { _priceCtx = c; priceSend(); } } });
            }
        })();
    }

    const PRODUCT_STATUSES = ['Локомотив', 'Новинка', 'Стабильный', 'Затухающий', 'Выведен из ассортимента'];

    /** Ответственный, статус и «Заметки» — в левом верхнем углу шапки, где раньше было пусто. */
    function _buildHeadMetaHtml(art) {
        const md = art.manual_data || {};
        const responsible = (md.responsible || '').replace(/"/g, '&quot;');
        const status = md.status || '';
        const statusOptions = `<option value=""${!status ? ' selected' : ''}>Статус —</option>` +
            PRODUCT_STATUSES.map(s =>
            `<option value="${s}"${s === status ? ' selected' : ''}>${s}</option>`).join('');
        const hasNotes = Object.values(_notesCache[art.nm_id] || {}).some(n => n && (n.text || n.image));
        const on = _notesVisible ? ' is-on active' : '';
        return `<div class="rnp-head-meta">
          <input class="rnp-meta-input" value="${responsible}" placeholder="Ответственный"
            onblur="RNP.saveMeta(${art.nm_id},'responsible',this.value)">
          <button type="button" class="rnp-price-btn up" title="Поднять цену на WB" onclick="RNP.openPrice(${art.nm_id},1)">▲</button>
          <select class="rnp-meta-select" onchange="RNP.saveMeta(${art.nm_id},'status',this.value)">${statusOptions}</select>
          <button type="button" class="rnp-price-btn dn" title="Снизить цену на WB" onclick="RNP.openPrice(${art.nm_id},-1)">▼</button>
          <button type="button" class="rnp-head-notes-btn${on}" title="${_notesVisible ? 'Скрыть заметки по дням' : 'Показать заметки по дням'}" onclick="RNP.toggleNotes(!RNP.notesVisible())">${_noteSvg()}<span>Заметки${hasNotes ? ' •' : ''}</span></button>
        </div>`;
    }

    // Телефон: таблица едет только по одной оси за жест. Первое заметное движение пальца выбирает ось
    // (вправо-влево или вверх-вниз), вторая ось на время жеста держится на месте, так что по диагонали не «плывёт».
    // Раньше вторая ось отключалась через overflow:hidden: на iPhone это сбрасывало горизонтальную позицию в начало
    // (после сдвига к поздним дням любой вертикальный свайп возвращал таблицу к названиям строк). Теперь стили не трогаем:
    // позицию второй оси просто возвращаем на запомненную.
    function _bindAxisLock(body) {
        if (!body || body.__rnpAxisLock) return;
        body.__rnpAxisLock = true;
        let x0 = 0, y0 = 0, axis = '', timer = 0, touching = false, lockL = 0, lockT = 0;
        const restore = () => { clearTimeout(timer); axis = ''; };
        // Ось освобождаем, когда инерция закончилась (нет событий прокрутки 160 мс).
        const restoreLater = () => { clearTimeout(timer); timer = setTimeout(restore, 160); };
        body.addEventListener('touchstart', (e) => {
            if (!_isPhone() || !e.touches || e.touches.length !== 1) return;
            clearTimeout(timer); touching = true;
            x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; axis = '';
        }, { passive: true });
        body.addEventListener('touchmove', (e) => {
            if (axis || !_isPhone() || !e.touches || e.touches.length !== 1) return;
            const dx = Math.abs(e.touches[0].clientX - x0), dy = Math.abs(e.touches[0].clientY - y0);
            if (Math.max(dx, dy) < 6) return;
            axis = dx > dy ? 'x' : 'y';
            lockL = body.scrollLeft; lockT = body.scrollTop;
        }, { passive: true });
        // Упор в край таблицы: дальше тянуть нельзя (на старых iOS резинка показывает пустой угол).
        let px = 0, py = 0;
        body.addEventListener('touchstart', (e) => { if (e.touches && e.touches.length === 1) { px = e.touches[0].clientX; py = e.touches[0].clientY; } }, { passive: true });
        body.addEventListener('touchmove', (e) => {
            if (!_isPhone() || !e.cancelable || !e.touches || e.touches.length !== 1) return;
            const x = e.touches[0].clientX, y = e.touches[0].clientY, dx = x - px, dy = y - py;
            px = x; py = y;
            const maxL = body.scrollWidth - body.clientWidth;
            if (Math.abs(dx) > Math.abs(dy) && ((dx > 0 && body.scrollLeft <= 0) || (dx < 0 && body.scrollLeft >= maxL - 1))) e.preventDefault();
        }, { passive: false });
        body.addEventListener('touchend', () => { touching = false; restoreLater(); }, { passive: true });
        body.addEventListener('touchcancel', () => { touching = false; restore(); }, { passive: true });
        body.addEventListener('scroll', () => {
            if (axis === 'y' && body.scrollLeft !== lockL) body.scrollLeft = lockL;
            else if (axis === 'x' && body.scrollTop !== lockT) body.scrollTop = lockT;
            if (axis && !touching) restoreLater();
        }, { passive: true });
    }

    // Телефон: таблица на весь месяц (30+ колонок × 80 строк) слишком тяжела для мобильного браузера.
    // Рисуем последние 14 дней; ИТОГ за период по-прежнему считается по всему периоду (_allDays).
    const PHONE_DAYS = 14;
    let _phoneAllDays = false;
    function _phoneTrimCal(cal) {
        if (!_isPhone() || _phoneAllDays || !cal || cal.mode === 'month') return cal;
        const past = cal.days.filter(d => !d.isFuture);
        if (past.length <= PHONE_DAYS) return cal;
        const keep = past.slice(-PHONE_DAYS);
        return { ...cal, days: keep, _allDays: cal.days, _hiddenDays: past.length - keep.length };
    }
    function phoneAllDays() {
        _phoneAllDays = true;
        return _renderActiveTable();
    }

    function _buildTableHTML(art, stockBySize, rawData, cal) {
        _metricRowSeq = 0;
        let cols = _buildCols(rawData, art, cal);
        // «ИТОГ за период» в конце таблицы (только недельный вид): сумма или среднее по дням текущего месяца до сегодня.
        let periodExtra = 0;
        if (cal.mode !== 'month') {
            const pd = (cal._allDays || cal.days).filter(d => !d.isFuture).map(d => d.date);
            if (pd.length) {
                cols.push({ type: 'period', isPeriodCol: true, colKey: 'period-total', date: pd[pd.length - 1], dates: pd,
                    data: _applyColPlans(_derive(_aggWeek(rawData, pd), art), art, pd) });
                periodExtra = 1;
            }
        }
        const ahead = _withPlanAhead(cols, cal, !!periodExtra);
        cols = ahead.cols; cal = ahead.cal;
        const sheetHead = _compareNm && _compareNm !== art.nm_id
            ? ''
            : _buildSheetHeadRows(art, stockBySize, rawData, cal);
        const galleryCls = cal.mode === 'month' ? ' rnp-sheet-table--months' : '';
        const headRows = _notesVisible ? 4 : 3;
        const notesRow = _notesVisible ? `<tr class="rnp-notes-head-row">
              ${_buildNotesHeadCells(cols, art)}
            </tr>` : '';
        const firstTimelineIdx = cols.findIndex(c => c.type === 'day' || c.type === 'month');

        if (cal.mode === 'month') {
            const monthHeadRows = _notesVisible ? 4 : 3;
            const totalSt = _stickyColAttrs(0, cols, 11, 31);
            const totalTh = `<th class="rnp-th-week rnp-th-total rnp-data-col${totalSt.cls}"${totalSt.style ? ` style="${totalSt.style}"` : ''}>ИТОГ</th>`;
            const monthThs = cal.months.map((m, i) => {
                const cls = [
                    'rnp-th-month-col', 'rnp-month-col',
                    m.isCurrent ? 'is-current' : '',
                    m.isFuture ? 'rnp-th-future' : '',
                    i === 0 ? 'rnp-cell-month-start' : '',
                ].filter(Boolean).join(' ');
                return `<th class="rnp-th-date ${cls}" title="${m.fullName}">${m.label}</th>`;
            }).join('');
            const monthSubs = cal.months.map(m =>
                `<th class="rnp-th-dow rnp-month-col${m.isCurrent ? ' is-current' : ''}">${m.dayCount} дн</th>`
            ).join('');

            return `
        <table class="${_sheetTableClass(`${galleryCls}${_notesVisible ? '' : ' rnp-sheet-table--no-notes'}`)}" style="${_sheetVarsStyle(cal)}">
          ${_colgroupHTML(cal, periodExtra)}
          <thead>
            ${sheetHead}
            <tr class="rnp-cal-quarter-row">
              <th class="rnp-th-metric" rowspan="${monthHeadRows}">${_buildHeadMetaHtml(art)}</th>
              <th class="rnp-th-spark" rowspan="${monthHeadRows}"></th>
              <th class="rnp-th-year-band" colspan="${cols.length}">${_monthStickLabel(cal.rangeLabel, _leftFrozenPx(cal))}</th>
            </tr>
            <tr class="rnp-cal-date-row">
              ${totalTh}${monthThs}
            </tr>
            <tr class="rnp-dow-head-row">
              <th class="rnp-th-dow rnp-data-col${totalSt.cls}"${totalSt.style ? ` style="${totalSt.style}"` : ''}></th>
              ${monthSubs}
            </tr>
            ${notesRow}
          </thead>
          <tbody>
            ${_renderSectionsLazy(_sectionsForView(), cols, art, firstTimelineIdx)}
          </tbody>
        </table>`;
        }

        const nPrev = cal.weeks.length + (cal.weeks.length ? 1 : 0);
        const nCurr = cal.days.length;
        const firstDayIdx = firstTimelineIdx;

        const weekThs = cal.weeks.map((w, wi) => {
            const st = _stickyColAttrs(wi, cols, 11, 30);
            return `<th class="rnp-th-week rnp-data-col${st.cls}"${st.style ? ` style="${st.style}"` : ''}>${w.label || ('Нед ' + w.weekNum)}</th>`;
        }).join('');
        const totalCi = cal.weeks.length;
        const totalSt = totalCi < cols.length ? _stickyColAttrs(totalCi, cols, 11, 31) : { cls: '', style: '' };
        const totalTh = cal.weeks.length
            ? `<th class="rnp-th-week rnp-th-total rnp-data-col${totalSt.cls}"${totalSt.style ? ` style="${totalSt.style}"` : ''}>ИТОГ</th>`
            : '';
        const dayThs = cal.days.map((d, i) => {
            const ci = totalCi + (cal.weeks.length ? 1 : 0) + i;
            return `<th class="rnp-th-date rnp-day-col${d.isToday ? ' today' : ''}${d.isFuture ? ' rnp-th-future' : ''}${i === 0 ? ' rnp-cell-month-start' : ''}">${d.label}</th>`;
        }).join('');
        const dowWeeks = cal.weeks.map((w, wi) => {
            const st = _stickyColAttrs(wi, cols, 11, 29);
            return `<th class="rnp-th-dow rnp-data-col${st.cls}"${st.style ? ` style="${st.style}"` : ''}></th>`;
        }).join('');
        const dowTotalSt = totalCi < cols.length ? _stickyColAttrs(totalCi, cols, 11, 29) : { cls: '', style: '' };
        const dowTotal = cal.weeks.length
            ? `<th class="rnp-th-dow rnp-data-col${dowTotalSt.cls}"${dowTotalSt.style ? ` style="${dowTotalSt.style}"` : ''}></th>`
            : '';
        const dowDays = cal.days.map(d =>
            `<th class="rnp-th-dow rnp-day-col">${d.dow || ''}</th>`).join('');

        return `
        <table class="${_sheetTableClass(`${galleryCls}${_notesVisible ? '' : ' rnp-sheet-table--no-notes'}`)}" style="${_sheetVarsStyle(cal)}">
          ${_colgroupHTML(cal, periodExtra)}
          <thead>
            ${sheetHead}
            <tr class="rnp-cal-month-row">
              <th class="rnp-th-metric" rowspan="${headRows}">${_buildHeadMetaHtml(art)}</th>
              <th class="rnp-th-spark" rowspan="${headRows}"></th>
              ${nPrev ? `<th class="rnp-th-month rnp-th-month-prev" colspan="${nPrev}" style="left:${_metricW() + _sparkW()}px">${cal.prevName}</th>` : ''}
              <th class="rnp-th-month rnp-th-month-curr" colspan="${nCurr}">${_monthStickLabel(cal.currName, _leftFrozenPx(cal), ahead.btn)}</th>
              ${periodExtra ? `<th class="rnp-th-week rnp-th-total rnp-data-col rnp-period-total-th" rowspan="${headRows}">ИТОГ<small>за период</small></th>` : ''}
              ${ahead.month}
            </tr>
            <tr class="rnp-cal-date-row">
              ${weekThs}${totalTh}${dayThs}${ahead.dates}
            </tr>
            <tr class="rnp-dow-head-row">
              ${dowWeeks}${dowTotal}${dowDays}${ahead.dow}
            </tr>
            ${notesRow}
          </thead>
          <tbody>
            ${_renderSectionsLazy(_sectionsForView(), cols, art, firstDayIdx)}
          </tbody>
        </table>`;
    }

    // Финансовый отчёт WB (продажи, возвраты, реализация, логистика…) приходит после закрытия дня.
    // Для сегодняшней колонки там ещё нет данных — показываем «—», а не 0, который выглядит как ошибка.
    const FINANCE_DAY_KEYS = new Set([
        'sales_count', 'sales_sum', 'sales_net', 'avg_check_sales', 'plan_sales_pct', 'return_pct', 'buyout_pct', 'returns_count', 'cancels_count', 'buyout_fin_pct',
        'logistics_per_unit', 'logistics_pct', 'storage_pct', 'realization', 'to_transfer', 'to_transfer_unit',
        'delivery_sum', 'penalty_sum', 'storage_sum', 'deduction_sum', 'log_to_pvz_avg',
        'acceptance_sum', 'to_withdraw', 'acquiring_sum', 'compensation_sum', 'additional_sum', 'wb_commission', 'other_net_sum', 'other_disp', 'cost_price_val', 'profit', 'net_profit', 'profit_per_unit', 'margin_pct', 'roi_pct',
    ]);

    /** Отчёт WB за вчера приходит утром или днём. Пока его нет, продажи, выкуп и прибыль этого дня не нули и не «худший день»:
     *  в клетках прочерк (во «Вместе» видна часть Ozon), в подсветку день не входит. Отчёт точно работает, если за другие дни он есть. */
    function _wbReportWait(col) {
        if (_mp() === 'ozon' || !col || col.type !== 'day' || col.byArt || col.isFuture || col.isToday) return false;
        const d = col.colKey, has = (t) => t && Number(t.realization) > 0;
        return d === _wbAddDays(_wbTodayStr(), -1) && !has(_cabTotals[d]) && has(_cabTotals[_wbAddDays(d, -1)]);
    }

    // Раскрытие «Заказы»/«Продажи» на две строки: склад продавца (FBS) и склад WB (FBO).
    const _splitOpen = new Set();
    try { JSON.parse(localStorage.getItem('rnp_split_open') || '[]').forEach(k => _splitOpen.add(k)); } catch (e) {}

    // Подстроки «Штрафы» / «Прочие удержания» по видам (только «Общий»). Сумма подстрок = строке блока.
    function _finSubRows(m, cols, firstDayIdx) {
        let def = (m.key === 'other_disp' && _mp() === 'ozon') ? FIN_SPLITS_OZ_DED : _finDef(m.key);
        if (def === FIN_SPLITS_OZ_DED && _ozHasComp) def = { ...def, subs: def.subs.map((x) => x.key === 'ded_rest' ? { ...x, label: 'Остаток отчёта Ozon (после баллов)' } : x) };
        const rgb = def.cls === 'pen' ? '239,68,68' : def.cls === 'log' ? '128,128,128' : def.cls === 'com' ? '34,197,94' : '245,158,11';
        const mx = Math.max(1, ...cols.filter(c => c.type === 'day' && c.data && !c.isFuture).map(c => Math.abs(Number(c.data[m.key]) || 0)));
        return def.subs.map(sub => {
            const pctSub = sub.type === 'pct';
            const rowTotal = cols.reduce((x, c) => x + (c.type === 'day' && c.data && !c.isFuture ? Math.abs(Number(c.data[sub.key]) || 0) : 0), 0);
            const cells = cols.map((col, ci) => {
                const d = col.data;
                const isDay = col.type === 'day', isMonth = col.type === 'month';
                const cls = [
                    isDay ? 'rnp-day-col' : '', isMonth ? 'rnp-month-col' : '',
                    (col.isToday || col.isCurrent) ? 'rnp-cell-today' : '',
                    ci === firstDayIdx ? 'rnp-cell-month-start' : '',
                    col.isFuture ? 'rnp-cell-future' : '',
                    col.type === 'week' ? 'rnp-cell-week' : '',
                    col.type === 'total' ? 'rnp-cell-total' : '',
                    'rnp-cell-split-sub', col.isPeriodCol ? 'rnp-cell-period' : '',
                ].filter(Boolean).join(' ');
                const colW = isDay ? 'rnp-day-col' : (isMonth ? 'rnp-month-col' : 'rnp-data-col');
                const sticky = _stickyDataAttrs(ci, cols);
                let txt = '', style = sticky.style || '';
                if (!col.isFuture && d) {
                    const v = pctSub ? (Number(d[sub.key]) || 0) : Math.round(Number(d[sub.key]) || 0);
                    const pending = isDay && col.isToday && !(Number(d[m.key]) > 0);
                    txt = pending ? '—' : (pctSub ? _fmt(v, 'pct') : _fmt(v, 'som'));
                    if (false) { // подстроки без цветной подсветки: цифры на тёмном/светлом фоне как есть
                        const a = Math.min(1, Math.abs(v) / mx);
                        style += `${style ? ';' : ''}background:rgba(${rgb},${(0.10 + 0.35 * a).toFixed(2)})`;
                    }
                }
                return `<td class="${cls} ${colW}${sticky.cls}"${style ? ` style="${style}"` : ''}>${txt}</td>`;
            }).join('');
            return `<tr class="rnp-row-split-sub rnp-row-fin-${def.cls}${rowTotal === 0 ? ' rnp-sub-zero' : ''}">
              <td class="rnp-metric-col rnp-metric-sub">${sub.label}</td>
              <td class="rnp-spark-col"></td>${cells}
            </tr>`;
        }).join('');
    }

    function _splitSubRows(m, cols, firstDayIdx) {
        if (_finDef(m.key)) return _finSubRows(m, cols, firstDayIdx);
        const isOrders = m.key === 'orders_count';
        const isStorage = m.key === 'storage_sum';
        const fbsKey = isStorage ? 'storage_fbs' : (isOrders ? 'orders_fbs' : 'sales_fbs');
        const noun = isStorage ? 'Хранение' : (isOrders ? 'Заказы' : 'Продажи');
        const mk = (kind, label) => {
            const cells = cols.map((col, ci) => {
                const d = col.data;
                const isDay = col.type === 'day', isMonth = col.type === 'month';
                const cls = [
                    isDay ? 'rnp-day-col' : '', isMonth ? 'rnp-month-col' : '',
                    (col.isToday || col.isCurrent) ? 'rnp-cell-today' : '',
                    ci === firstDayIdx ? 'rnp-cell-month-start' : '',
                    col.isFuture ? 'rnp-cell-future' : '',
                    col.type === 'week' ? 'rnp-cell-week' : '',
                    col.type === 'total' ? 'rnp-cell-total' : '',
                    'rnp-cell-split-sub', col.isPeriodCol ? 'rnp-cell-period' : '', kind === 'fbs' ? 'rnp-cell-fbs' : '',
                ].filter(Boolean).join(' ');
                const colW = isDay ? 'rnp-day-col' : (isMonth ? 'rnp-month-col' : 'rnp-data-col');
                const sticky = _stickyDataAttrs(ci, cols);
                const total = Math.round(Number(d?.[m.key]) || 0);
                let txt = '', title = '';
                if (!col.isFuture && d) {
                    const fbs = Math.min(total, Math.round(Number(d[fbsKey]) || 0));
                    // Продажи идут из финотчёта WB: пока он не вышел, раскладывать нечего.
                    if (isStorage && kind === 'fbs') {
                        title = ' title="WB не берёт плату за хранение товара на складе продавца"';
                    }
                    if (!isOrders && !isStorage && total <= 0 && (isDay || col.type === 'month')) {
                        txt = '—'; title = ' title="Отчёт WB ещё не вышел"';
                    } else {
                        txt = String(kind === 'fbs' ? fbs : total - fbs);
                    }
                }
                return `<td class="${cls} ${colW}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}${title}>${txt}</td>`;
            }).join('');
            return `<tr class="rnp-row-split-sub${kind === 'fbs' ? ' rnp-row-fbs' : ''}">
              <td class="rnp-metric-col rnp-metric-sub">${label}</td>
              <td class="rnp-spark-col"></td>${cells}
            </tr>`;
        };
        return mk('fbs', `${noun} FBS (склад продавца)`) + mk('fbo', `${noun} FBO (склад WB)`);
    }

    function toggleSplit(key) {
        if (_splitOpen.has(key)) _splitOpen.delete(key); else _splitOpen.add(key);
        try { localStorage.setItem('rnp_split_open', JSON.stringify([..._splitOpen])); } catch (e) {}
        return _renderActiveTable();
    }

    // Условное форматирование: цвет говорит «хорошо / плохо», а не «больше / меньше соседних дней».
    //  • Объёмы рекламы (показы, клики, корзины, заказы с РК) не красим: они зависят от бюджета.
    //  • Эффективность рекламы (ДРР, CPO, ROAS) красим по доле расхода РК в прибыли до рекламы —
    //    одинаково во всех трёх строках дня. Дни почти без рекламы в оценке не участвуют.
    //  • Остальные строки — «от красного к зелёному» по дням, но шкала режется по 10–90-му процентилю,
    //    чтобы один выброс (ROAS 1 273 при расходе 2 сома) не обесцвечивал остальные дни.
    // low — чем меньше, тем зеленее (стоимости, доли расходов), high — чем больше, тем зеленее.
    const SCALE_DIR = {
        orders_sum: 'high', sales_sum: 'high', sales_net: 'high', avg_check: 'high', avg_check_sales: 'high',
        organic_imp_pct: 'high', clicks: 'high', basket_pct: 'high', basket_count: 'high', orders_conv_pct: 'high', cro_pct: 'high',
        ad_ctr: 'high', ad_cro: 'high',
        realization: 'high', to_transfer: 'high', to_transfer_unit: 'high', profit_per_unit: 'high', roi_pct: 'high',
        ad_cpc: 'low', ad_cpm: 'low', log_to_pvz_avg: 'low', cancels_count: 'low', returns_count: 'low', buyout_fin_pct: 'high',
    };
    const HM_DIR = { low: 'low', cost: 'low', high: 'high', margin: 'high', profit: 'high' };
    const AD_EFF_KEYS = new Set(['drr_pct', 'drr_sales_pct', 'ad_cpo', 'ad_roas']);
    const AD_MIN_SPEND = 50;
    // «ИТОГ» в «По артикулам» не соревнуется с артикулами: сумма всех всегда «лучшая» и забирала бы метку себе
    const _isSeriesCol = c => !c.isFuture && !c.isTotalCol && c.data && (c.type === 'day' || c.type === 'week' || c.type === 'month');

    // ─── Подсветка «хорошо / плохо» ───────────────────────────────────────────────
    // Стиль выбирает пользователь (Настройки РНП → Подсветка таблицы), по умолчанию «Чёрная таблетка».
    // Ячейка получает только атрибуты (data-hr сильная роль, data-hs знак, data-ht тренд, --hv сила), а вид задаёт CSS
    // по html[data-rnp-heat]: смена стиля и шрифта применяется сразу, без перерисовки таблицы.
    const HEAT_KEY = 'nr_rnp_heat_v1';
    const HEAT_STYLES = [
        ['font', 'Цвет шрифта', 'как раньше'], ['A', 'Тепловая карта', 'мягкая заливка'], ['B', 'Точка', 'цветной маркер'],
        ['V', 'Таблетки-контур', 'крайние значения'], ['T', 'Стрелка тренда', '▲▼ к вчера'], ['S', 'Полоска', 'под цифрой'],
        ['F', 'Заливка крайних', 'белый текст'], ['Z', 'Крупные цифры', 'цвет + зебра'], ['P', 'Чёрная таблетка', 'лучшее / худшее'],
    ];
    // Правила порогов: dir 'high' — чем больше, тем лучше (good — от, bad — до); 'low' — чем меньше, тем лучше (good — до, bad — от).
    const HEAT_RULES = [
        { key: 'buyout_fin_pct',  label: 'Процент выкупа %',     dir: 'high', good: 60,  bad: 40, on: true },
        { key: 'organic_imp_pct', label: 'Органика переходов %', dir: 'high', good: 90,  bad: 70, on: true },
        { key: 'drr_pct',         label: 'ДРР %',                dir: 'low',  good: 5,   bad: 10, on: true },
        { key: 'margin_pct',      label: 'Маржинальность %',     dir: 'high', good: 40,  bad: 20, on: true },
        { key: 'roi_pct',         label: 'Рентабельность %',     dir: 'high', good: 100, bad: 30, on: false },
        { key: 'ad_ctr',          label: 'CTR',                  dir: 'high', good: 5,   bad: 2,  on: false },
        { key: 'basket_pct',      label: 'Корзина%',             dir: 'high', good: 8,   bad: 4,  on: false },
        { key: 'return_pct',      label: 'Процент возврата %',   dir: 'low',  good: 5,   bad: 15, on: false },
    ];
    // Шрифт таблицы: «Как в таблице Google» — Arial, широкий и жирный (владелец, 22 ноября 2026: мелкие цифры не читались).
    const HEAT_FONTS = [['site', 'Как на сайте', 'Aa 12 345'], ['sheet', 'Как в таблице Google', 'Aa 12 345'], ['wide', 'Широкий', 'Aa 12 345'], ['mono', 'Моноширинный', 'Aa 12 345']];
    function _heatDefaults() {
        const rules = {};
        HEAT_RULES.forEach(r => { rules[r.key] = { good: r.good, bad: r.bad, on: r.on }; });
        return { style: 'P', mode: 'auto', bn: true, bv: true, cap: false, font: 'site', fs: 0, rules };
    }
    function _heatLoad() {
        const d = _heatDefaults();
        try {
            const j = JSON.parse(localStorage.getItem(HEAT_KEY) || 'null');
            if (j && typeof j === 'object') {
                if (HEAT_STYLES.some(x => x[0] === j.style)) d.style = j.style;
                if (j.mode === 'thr' || j.mode === 'auto') d.mode = j.mode;
                ['bn', 'bv', 'cap'].forEach(k => { if (typeof j[k] === 'boolean') d[k] = j[k]; });
                if (HEAT_FONTS.some(x => x[0] === j.font)) d.font = j.font;
                if ([0, 1, 2].includes(Number(j.fs))) d.fs = Number(j.fs);
                Object.keys(d.rules).forEach(k => {
                    const r = j.rules && j.rules[k];
                    if (r) {
                        if (Number.isFinite(Number(r.good))) d.rules[k].good = Number(r.good);
                        if (Number.isFinite(Number(r.bad))) d.rules[k].bad = Number(r.bad);
                        if (typeof r.on === 'boolean') d.rules[k].on = r.on;
                    }
                });
            }
        } catch (e) {}
        return d;
    }
    let _heat = _heatLoad();
    function _heatSave() { try { localStorage.setItem(HEAT_KEY, JSON.stringify(_heat)); } catch (e) {} }
    function _heatApplyRoot() {
        const h = document.documentElement;
        h.setAttribute('data-rnp-heat', _heat.style);
        h.classList.toggle('rnp-heat-bn', !!_heat.bn);
        h.classList.toggle('rnp-heat-bv', !!_heat.bv);
        h.classList.toggle('rnp-heat-cap', !!_heat.cap);
        h.setAttribute('data-rnp-font', _heat.font || 'site');
        h.setAttribute('data-rnp-fs', String(_heat.fs || 0));
    }
    if (typeof document !== 'undefined' && document.documentElement) _heatApplyRoot();

    // Оттенки «хорошо / плохо»: k от −1 (плохо) до 1 (хорошо), a — сила 0…0.62.
    function _heatText(k, a) {
        const pct = Math.round(35 + Math.min(1, a / 0.6) * 65);
        return `color:color-mix(in srgb, ${k > 0 ? 'var(--green, #16a34a)' : 'var(--red, #dc2626)'} ${pct}%, var(--text-primary))${a > 0.35 ? ';font-weight:700' : ''}`;
    }

    /** Тон одной ячейки: сила, знак и сильная роль (pos — лучшее/выше порога, neg — худшее/ниже порога). */
    function _heatRule(key) {
        const r = _heat.rules[key]; const def = HEAT_RULES.find(x => x.key === key);
        return (r && def && r.on) ? { dir: def.dir, good: r.good, bad: r.bad } : null;
    }
    function _heatByRule(rule, v) {
        if (rule.dir === 'low') return v <= rule.good ? 'pos' : (v >= rule.bad ? 'neg' : '');
        return v >= rule.good ? 'pos' : (v <= rule.bad ? 'neg' : '');
    }

    /** Доля расхода РК в прибыли до рекламы: ≤35% — зелёный, ≥90% (или прибыль до рекламы ≤ 0) — красный. */
    function _adEffK(d) {
        const spend = Number(d.ad_spend) || 0;
        if (spend < AD_MIN_SPEND) return null;
        const before = (Number(d.profit) || 0) + (Number(d.ad_charged) || 0);
        const r = before > 0 ? spend / before : 9;
        const k = r <= 0.35 ? 1 : r >= 0.9 ? -1 : 1 - ((r - 0.35) / 0.55) * 2;
        return { k, a: Math.min(1, Math.abs(k)) * 0.6 };
    }

    /** Тоны для ряда значений одной группы (день / неделя / месяц): процентильная шкала 10–90, лучшее и худшее. */
    function _heatSeriesTones(vals, dir) {
        const sorted = vals.slice().sort((a, b) => a - b);
        const n = sorted.length;
        if (n < 3 || sorted[0] === sorted[n - 1]) return null;
        const lo = n >= 6 ? sorted[Math.floor((n - 1) * 0.1)] : sorted[0];
        const hi = n >= 6 ? sorted[Math.ceil((n - 1) * 0.9)] : sorted[n - 1];
        const mid = sorted[Math.floor((n - 1) / 2)];
        if (hi === lo) return null;
        const bestV = dir === 'low' ? sorted[0] : sorted[n - 1];
        const worstV = dir === 'low' ? sorted[n - 1] : sorted[0];
        return (v) => {
            const c = Math.min(hi, Math.max(lo, v));
            let k = c >= mid ? (hi > mid ? (c - mid) / (hi - mid) : 0) : (mid > lo ? -(mid - c) / (mid - lo) : 0);
            if (dir === 'low') k = -k;
            return { k, a: Math.min(1, Math.abs(k)) * 0.62, role: v === bestV ? 'pos' : (v === worstV ? 'neg' : '') };
        };
    }

    function _scaleFn(m, cols) {
        if (m.isPlan || m.competitor || m.cl) return null;
        const rule = _heat.mode === 'thr' ? _heatRule(m.key) : null;
        if (AD_EFF_KEYS.has(m.key)) {
            // Лучшее и худшее ровно одно: оценка дня упирается в край шкалы (реклама съела прибыль), и красными становились все дни разом.
            // При равной оценке решает само значение: у ROAS больше лучше, у ДРР и CPO меньше.
            const ks = {}, sign = m.key === 'ad_roas' ? 1 : -1;
            cols.forEach(c => { const v = _isSeriesCol(c) ? Number(c.data[m.key]) : 0; if (v) { const t = _adEffK(c.data); if (t) (ks[c.type] = ks[c.type] || []).push([t.k, sign * v]); } });
            const ext = {};
            Object.keys(ks).forEach(t => { const arr = ks[t].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const w = arr[0], b = arr[arr.length - 1]; if (arr.length >= 3 && (w[0] !== b[0] || w[1] !== b[1])) ext[t] = { best: b, worst: w }; });
            const isEnd = (e, k, v) => e[0] === k && e[1] === sign * v;
            return (col, v) => {
                if (!(_isSeriesCol(col) && Number(v))) return null;
                const t = _adEffK(col.data);
                if (!t) return null;
                const e = ext[col.type];
                let role = e ? (isEnd(e.best, t.k, Number(v)) ? 'pos' : (isEnd(e.worst, t.k, Number(v)) ? 'neg' : '')) : '';
                if (rule) role = _heatByRule(rule, Number(v));
                return { k: t.k, a: t.a, role };
            };
        }
        const dir = SCALE_DIR[m.key] || HM_DIR[m.hm];
        if (!dir) return null;
        const adRow = m.key.startsWith('ad_');
        const okCol = c => _isSeriesCol(c) && !(FINANCE_DAY_KEYS.has(m.key) && _wbReportWait(c)) && !(adRow && (Number(c.data.ad_spend) || 0) < AD_MIN_SPEND);
        const groups = {};
        cols.forEach(c => {
            if (!okCol(c)) return;
            const v = Number(c.data[m.key]);
            if (Number.isFinite(v) && v !== 0) (groups[c.type] = groups[c.type] || []).push(v);
        });
        const fns = {};
        Object.keys(groups).forEach(t => { const f = _heatSeriesTones(groups[t], dir); if (f) fns[t] = f; });
        if (!Object.keys(fns).length && !rule) return null;
        return (col, v) => {
            v = Number(v);
            if (!(okCol(col) && Number.isFinite(v) && v !== 0)) return null;
            const f = fns[col.type];
            const t = f ? f(v) : { k: 0, a: 0, role: '' };
            if (rule) t.role = _heatByRule(rule, v);
            return t;
        };
    }
    /** Направление метрики (для стрелки тренда): 'high' / 'low' / ''. */
    function _heatDirOf(m) { return AD_EFF_KEYS.has(m.key) ? 'low' : (SCALE_DIR[m.key] || HM_DIR[m.hm] || ''); }
    /** Атрибуты ячейки по тону: сила --hv, знак data-hs, сильная роль data-hr, жирность data-hb. */
    function _heatCellAttrs(t) {
        if (!t) return { attrs: '', style: '' };
        const sign = t.k > 0.12 ? 'pos' : (t.k < -0.12 ? 'neg' : '');
        const role = t.role || '';
        if (!sign && !role) return { attrs: '', style: '' };
        // Сильная роль без знака (порог): знак берём из роли, чтобы цвет совпал.
        const sg = role || sign;
        return { attrs: ` data-hs="${sg}"${role ? ` data-hr="${role}"` : ''}${t.a > 0.35 || role ? ' data-hb="1"' : ''}`, style: `--hv:${(role ? Math.max(t.a, 0.62) : t.a).toFixed(2)}` };
    }

    // Цена не меняется каждый день: в дни без заказов берём последнюю известную цену из более ранних дней.
    function _carryVal(art, cols, ci, key) {
        const map = _priceDaily[Number(art.nm_id)] || {};
        for (let i = ci; i >= 0; i--) {
            const c = cols[i];
            if (!c || c.type !== 'day') continue;
            const v = Number(map[c.date]?.[key]);
            if (v > 0) return v;
        }
        return 0;
    }
    // Неделя / месяц / итог: среднее по дням, где цена известна.
    function _priceAgg(art, col, key) {
        const map = _priceDaily[Number(art.nm_id)] || {};
        const vs = (col.dates || []).map(d => Number(map[d]?.[key])).filter(v => v > 0);
        return vs.length ? vs.reduce((x, y) => x + y, 0) / vs.length : 0;
    }

    // ─── Ленивые секции таблицы артикула ────────────────────────────────────────
    // Строки ниже первого экрана на первой отрисовке — заглушки с высотой; настоящие строки
    // подставляются, когда заглушка подъезжает к экрану, либо по одной секции в простое браузера.
    const LAZY_ROW_BUDGET = 40;
    const LAZY_ROW_H = 26;
    let _lazyRowsOn = false;
    let _lazyPending = null;
    let _lazyIo = null;

    let _secCtx = null;
    function _renderSectionsLazy(secs, cols, art, firstIdx) {
        _secCtx = { nm: art.nm_id, cols, firstIdx, art };
        if (!_lazyRowsOn) return secs.map(s => _renderSection(s, cols, art, firstIdx)).join('');
        let used = 0;
        const total = secs.reduce((n, s) => n + (_collapsedSections.has(`${art.nm_id}:${s.id}`) ? 1 : _sectionRows(s, art).length + 1), 0);
        const budget = art === BYART_ART ? 8 : LAZY_ROW_BUDGET;
        if (total <= budget + 25) return secs.map(s => _renderSection(s, cols, art, firstIdx)).join('');
        const pending = { nm: art === BYART_ART ? BYART_TAB : art.nm_id, fns: new Map() };
        const out = secs.map(s => {
            const n = _sectionRows(s, art).length;
            if (!n) return '';
            const collapsed = _collapsedSections.has(`${art.nm_id}:${s.id}`);
            const rows = collapsed ? 1 : n + 1;
            if (used < budget) { used += rows; return _renderSection(s, cols, art, firstIdx); }
            pending.fns.set(s.id, () => _renderSection(s, cols, art, firstIdx));
            return `<tr class="rnp-lazy-sec" data-lazy-sec="${s.id}"><td colspan="${cols.length + 2}" style="height:${rows * LAZY_ROW_H}px;padding:0;border:0"></td></tr>`;
        }).join('');
        _lazyPending = pending.fns.size ? pending : null;
        return out;
    }

    function _lazyFillOne(stub, pending) {
        const fn = pending.fns.get(stub.getAttribute('data-lazy-sec'));
        pending.fns.delete(stub.getAttribute('data-lazy-sec'));
        if (_lazyIo) _lazyIo.unobserve(stub);
        if (fn) stub.insertAdjacentHTML('beforebegin', fn());
        stub.remove();
    }

    function _startLazyFill(body) {
        const pending = _lazyPending;
        if (_lazyIo) { _lazyIo.disconnect(); _lazyIo = null; }
        if (!pending || !body) return;
        const alive = () => _lazyPending === pending && document.contains(body) && String(_activeNm) === String(pending.nm);
        const finish = () => { if (_lazyPending === pending) _lazyPending = null; _renumberRnpRows(body); if (pending.nm !== BYART_TAB) _saveRnpShell(); };
        const stubs = () => [...body.querySelectorAll('tr.rnp-lazy-sec')];
        if ('IntersectionObserver' in window) {
            _lazyIo = new IntersectionObserver((es) => {
                if (!alive()) return;
                const vis = es.filter(e => e.isIntersecting && e.target.isConnected).map(e => e.target);
                // «по артикулам» (сотни столбцов): по одному разделу за кадр, чтобы экран не замирал
                const one = () => { if (!alive()) return; const st = vis.shift(); if (st && st.isConnected) _lazyFillOne(st, pending); if (!stubs().length) finish(); else if (vis.length) requestAnimationFrame(one); };
                if (pending.nm === BYART_TAB) { one(); return; }
                let did = false;
                vis.forEach(st => { _lazyFillOne(st, pending); did = true; });
                if (did && !stubs().length) finish();
            }, { root: null, rootMargin: '700px 0px' });
            stubs().forEach(st => _lazyIo.observe(st));
        }
        const step = () => {
            if (!alive()) return;
            const st = stubs()[0];
            if (!st) { finish(); return; }
            _lazyFillOne(st, pending);
            if (stubs().length) idle(step); else finish();
        };
        const idle = (f) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 600 }) : setTimeout(f, 80));
        setTimeout(() => idle(step), 250);
    }

    function _cancelLazyFill() {
        _lazyPending = null;
        if (_lazyIo) { _lazyIo.disconnect(); _lazyIo = null; }
    }

    /** Полоса блока: до «ИТОГ», сам «ИТОГ» (цельный столбец), после него дни плана вперёд. */
    function _secBarCells(cols) {
        const n = cols.length, pi = cols.findIndex(c => c.isPeriodCol);
        if (n < 2) return '<td class="rnp-section-fill"></td>';
        const fill = (k) => k > 0 ? `<td class="rnp-section-fill" colspan="${k}"></td>` : '';
        return pi > 0 && pi < n - 1
            ? `${fill(pi)}<td class="rnp-section-end rnp-section-mid"></td>${fill(n - pi - 2)}<td class="rnp-section-end rnp-section-last"></td>`
            : `${fill(n - 1)}<td class="rnp-section-end"></td>`;
    }

    function _renderSection(sec, cols, art, firstDayIdx) {
        if (!_sectionRows(sec, art).length) return '';
        const key = `${art.nm_id}:${sec.id}`;
        const collapsed = _collapsedSections.has(key);
        const arrow = collapsed ? '▸' : '▾';
        const hdr = sec.noHeader ? '' : `<tr class="rnp-section-hdr" data-sec="${sec.id}" onclick="RNP.toggleSection(${art.nm_id},'${sec.id}')">
          <td class="rnp-metric-col rnp-section-stick rnp-gs-section-title">${arrow} ${_secLabel(sec)}</td>
          <td class="rnp-spark-col rnp-section-stick"></td>
          ${_secBarCells(cols)}
        </tr>`;
        if (collapsed && !sec.noHeader) return hdr;
        if (collapsed && sec.noHeader) return '';

        if (!_sectionRows(sec, art).length) return '';
        const daySeries = cols.filter(c => (c.type === 'day' || c.type === 'month') && !c.isFuture && !c.isTotalCol);
        if (_sectionRows(sec, art).some(m => m.key === 'plan_fulfillment_pct')) cols.forEach(c => { if (c.data && !c.isFuture) c.data.plan_fulfillment_pct = _planDone(art, c); });

        const rows = _sectionRows(sec, art).map(m => {
            const scaleFn = _scaleFn(m, cols);
            const sparkVals = daySeries.map(c => (c.data && c.data[m.key]) || 0);
            const spark = m.isPlan ? '' : _sparkline(sparkVals, 36, 14);

            const cells = cols.map((col, ci) => {
                const d = col.data;
                const isWeek = col.type === 'week';
                const isTotal = col.type === 'total';
                const isToday = col.isToday || col.isCurrent;
                const isMonthStart = ci === firstDayIdx;
                const isFuture = col.isFuture;
                const isDay = col.type === 'day';
                const isMonth = col.type === 'month';
                const cls = [
                    isDay ? 'rnp-day-col' : '',
                    isMonth ? 'rnp-month-col' : '',
                    isToday ? 'rnp-cell-today' : '',
                    isMonthStart ? 'rnp-cell-month-start' : '',
                    isFuture ? 'rnp-cell-future' : '',
                    isWeek ? 'rnp-cell-week' : '',
                    isTotal ? 'rnp-cell-total' : '',
                    col.isPeriodCol ? 'rnp-cell-period' : '',
                    m.competitor ? 'rnp-cell-competitor' : '',
                    m.hero && (isWeek || isTotal || isMonth) ? 'rnp-cell-hero' : '',
                ].filter(Boolean).join(' ');
                const sticky = _stickyDataAttrs(ci, cols);
                const colWCls = isDay ? 'rnp-day-col' : (isMonth ? 'rnp-month-col' : 'rnp-data-col');

                if (m.isPlan) {
                    if (art.nm_id < 0) {
                        const gv = _planOf(art, col, m.key), gs = Number(gv) > 0;
                        return `<td class="${cls} rnp-cell-plan${gs ? ' rnp-cell-plan--set' : ''} ${colWCls}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}>${gs ? _fitNum(_fmt(_planShow(gv, m.type), m.type)) : (isFuture ? '' : '—')}</td>`;
                    }
                    // Raw plan quantities now live in `rnp_plans`, keyed per day (see
                    // Задача 3 — "Планирование"). Day cells stay directly editable here
                    // (writes straight into rnp_plans); week/month/total plan cells are
                    // now read-only aggregates (sum of their days) — matching how every
                    // other aggregated metric in these columns is display-only.
                    if (isDay) {
                        const pv = _planVal(art, m.key, [col.colKey]);
                        const pvStr = m.type === 'int' ? _planUp(pv) : Number(pv) >= 10 ? Math.round(pv) : Math.round(Number(pv) * 10) / 10;
                        const valAttr = pv !== '' && pv != null ? ` value="${String(pvStr).replace('.', ',')}"` : '';
                        const setCls = pv !== '' && pv != null && Number(pv) !== 0 ? ' rnp-cell-plan--set' : '';
                        return `<td class="${cls} rnp-cell-plan${setCls} ${colWCls}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}>
                          <input type="text" inputmode="decimal"${valAttr}
                            class="rnp-plan-input" placeholder=""
                            onchange="RNP.savePlan(${art.nm_id},'${m.key}','${col.colKey}',this.value)">
                        </td>`;
                    }
                    const aggVal = _planVal(art, m.key, col.dates || []);
                    const aggStr = aggVal !== '' && aggVal != null ? _fmt(_planShow(aggVal, m.type), m.type) : '—';
                    const setCls = aggVal !== '' && aggVal != null && Number(aggVal) !== 0 ? ' rnp-cell-plan--set' : '';
                    return `<td class="${cls} rnp-cell-plan${setCls} ${colWCls}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}>${_fitNum(aggStr)}</td>`;
                }

                if (m.key === 'ozon_payout' && isDay && !isFuture && art.nm_id === -1) {
                    const pv = _ozPay[col.colKey];
                    return `<td class="${cls} rnp-cell-plan${pv ? ' rnp-cell-plan--set' : ''} ${colWCls}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}>
                      <input type="text" inputmode="decimal"${pv != null ? ` value="${pv}"` : ''} class="rnp-plan-input" placeholder="" aria-label="Выплата Ozon ${col.colKey}"
                        onchange="RNP.saveOzPayout('${col.colKey}',this.value)">
                    </td>`;
                }
                if (m.key === 'op_expense' && isDay && !isFuture && !col.byArt && !_activeGroup) {
                    const ev = _opxSum(art, col);
                    return `<td class="${cls} ${colWCls}${sticky.cls}"${sticky.style ? ` style="${sticky.style}"` : ''}><button type="button" class="rnp-opx${ev ? '' : ' z'}" onclick="RNP.openExpense(${art.nm_id},'${col.colKey}')" aria-label="Внести расход ${col.colKey}">${ev ? _fitNum(_fmt(ev, 'som')) : '+'}</button></td>`;
                }
                let val = d ? d[m.key] : null;
                if (m.expense) { const ev = _opxSum(art, col); val = m.key === 'op_expense' ? ev : (d ? (Number(d.profit) || 0) - ev : null); }
                let priceChanged = false;
                if (m.carry && !isFuture && !col.byArt) {
                    if (isDay) {
                        val = _carryVal(art, cols, ci, m.key);
                        let pi = ci - 1;
                        while (pi >= 0 && cols[pi].type !== 'day') pi--;
                        if (pi >= 0) {
                            const pv = _carryVal(art, cols, pi, m.key);
                            priceChanged = pv > 0 && val > 0 && Math.round(pv) !== Math.round(val);
                        }
                    } else {
                        val = _priceAgg(art, col, m.key);
                    }
                }
                const repWait = isDay && !(art.nm_id >= 8e9) && _wbReportWait(col);
                // Выполнение плана и доля рекламы от продаж без отчёта считались бы по нулевым продажам WB
                const financePending = isDay && FINANCE_DAY_KEYS.has(m.key) && !(Number(val) > 0) && (isToday || repWait) || repWait && (m.key === 'plan_fulfillment_pct' || m.key === 'drr_sales_pct');
                // Будущие дни: фактов ещё нет, поэтому ни нулей, ни процентов не рисуем.
                // Ручные поля (конкуренты, раздачи) без значения показываем пустыми, а не 0.
                const manualEmpty = (m.competitor || m.key === 'giveaways') && !(Number(val) > 0);
                const noBalance = (m.key === 'wb_balance' || m.key === 'wb_for_withdraw' || m.key === 'ozon_balance' || m.key === 'ozon_opening' || m.key === 'ozon_payout') && val == null;
                const balDayEmpty = m.key === 'ozon_balance' && isDay; // баланс Ozon только итогом за период (макет владельца, 26 ноября 2026)
                const str = (isFuture || manualEmpty || balDayEmpty) ? '' : ((financePending || noBalance) ? '—' : _fmt(val, m.type));
                const cc  = financePending ? '' : (m.hm && !scaleFn) ? _cellColor(val, m.hm) : (m.cl ? _cellColor(val, m.cl === 'planStrong' ? 'planStrong' : 'plan') : '');
                let style = sticky.style || '';
                if (cc === 'rnp-green')  style += (style ? ';' : '') + 'color:var(--green, #16a34a);font-weight:700';
                else if (cc === 'rnp-yellow') style += (style ? ';' : '') + 'font-weight:600';
                else if (cc === 'rnp-red')    style += (style ? ';' : '') + 'color:var(--red, #dc2626);font-weight:700';
                else if (m.bold) style += (style ? ';' : '') + 'font-weight:600';
                if (m.cl === 'planStrong' && cc) style += (style ? ';' : '') + 'font-weight:700';
                if (priceChanged) style += (style ? ';' : '') + 'color:var(--green, #16a34a);font-weight:800';
                // Подсветка «хорошо / плохо»: только атрибуты, вид задаёт CSS по выбранному стилю (Настройки РНП → Подсветка таблицы).
                let heatAttrs = '';
                if (scaleFn && !isFuture && !financePending) {
                    const ht = _heatCellAttrs(scaleFn(col, val));
                    if (ht.attrs) {
                        heatAttrs = ht.attrs;
                        style += (style ? ';' : '') + ht.style;
                        // Тренд к предыдущему дню (для стиля «Стрелка тренда»): хорошо или плохо, что значение выросло или упало.
                        const hd = _heatDirOf(m);
                        if (hd && col.type === 'day') {
                            let pv = null;
                            for (let pi = ci - 1; pi >= 0; pi--) {
                                const pc = cols[pi];
                                if (pc && pc.type === 'day' && !pc.isFuture && pc.data) { pv = Number(pc.data[m.key]); break; }
                            }
                            const cv = Number(val);
                            if (pv != null && Number.isFinite(pv) && Number.isFinite(cv) && cv !== pv) {
                                const up = cv > pv;
                                heatAttrs += ` data-ht="${up ? 'u' : 'd'}${(up === (hd === 'high')) ? 'g' : 'b'}"`;
                            }
                        }
                    }
                }
                // ЗАКАЗЫ / Продажи: a bar under the figure (CSS box-shadow), like Excel.
                // No extra DOM/flex inside the td — that blew up the sheet layout.
                let hitKind = '';
                if (!isFuture && d && (m.key === 'orders_count' || m.key === 'sales_count')) {
                    const planKey = m.key === 'orders_count' ? 'plan_orders' : 'plan_sales';
                    hitKind = _planHitKind(val, d[planKey]);
                }
                const rowNum = _metricRowSeq++;
                const numVal = !isFuture && !financePending && (val != null && val !== '' && !isNaN(parseFloat(val))) ? parseFloat(val) : null;
                const dataAttr = numVal != null
                    ? ` data-rnp-value="${numVal}" data-rnp-row="${rowNum}" data-rnp-col-idx="${ci}" data-rnp-metric="${m.key}"`
                    : '';
                // Today's orders_count is live/preliminary — WB publishes its own
                // final per-day report ~1 day later, but its own funnel widget
                // also shows a live-updating number for today, so we show ours
                // live too rather than hiding it. Just mark it clearly so it's
                // not mistaken for a finalized number. Only this metric, only
                // today's day column, no popups/animations per longstanding
                // project preference against UI interruptions.
                const isLiveToday = isDay && isToday && m.key === 'orders_count';
                const liveCls = isLiveToday ? ' rnp-cell-live' : '';
                const hitCls = hitKind ? ` rnp-cell-plan-hit rnp-cell-plan-hit--${hitKind}` : '';
                const fbsHint = d && d.fbs_ship_missing > 0 && (m.key === 'delivery_sum' || m.key === 'logistics_per_unit' || m.key === 'logistics_pct')
                    ? ' title="FBS: стоимость отправки не указана. Впишите её в Товары → FBS"' : '';
                const liveTitle = fbsHint || (isLiveToday
                    ? ' title="Сегодня — предварительные данные, ещё обновляются"'
                    : (financePending ? ' title="Финансовый отчёт WB придёт после закрытия дня"' : ''));
                const dedKind = (art.nm_id === -1 && (m.key === 'deduction_sum' || m.key === 'penalty_sum') && Number(val) > 0 && !isFuture)
                    ? (m.key === 'penalty_sum' ? 'penalty' : 'deduction') : '';
                const dedDates = dedKind ? (col.dates && col.dates.length ? col.dates : [col.colKey]) : [];
                const lateSk = (_rnpLatePending || !_rnpGotFull) && !isFuture && !m.isPlan && m.src !== 'manual' && (_RNP_CORE_KEYS[m.key] ? !_rnpGotFull && !Number(val) : (_RNP_SUM_KEYS[m.key] || !(Number(val) > 0)));
                const cellHtml = lateSk ? '<i class="nrs rnp-lsk" aria-hidden="true"></i>' : dedKind
                    ? `<span class="rnp-ded-link" title="Показать причину" onclick="RNP.openDeductions('${dedDates[0]}','${dedDates[dedDates.length - 1]}','${dedKind}')">${_fitNum(str ?? '')}</span>`
                    : _fitNum(str ?? '');
                return `<td class="${cls}${liveCls}${hitCls} ${colWCls}${sticky.cls}"${style ? ` style="${style}"` : ''}${liveTitle}${dataAttr}${heatAttrs}>${heatAttrs && !lateSk ? `<span class="rnp-hvs">${cellHtml}</span>` : cellHtml}</td>`;
            }).join('');
            const rowCls = [
                m.isPlan ? 'rnp-row-plan' : '',
                m.hero ? 'rnp-row-hero' : '',
                m.big ? 'rnp-row-big' : '',
                m.competitor ? 'rnp-row-competitor' : '',
                m.cl === 'planStrong' ? 'rnp-row-plan-strong' : '',
            ].filter(Boolean).join(' ');
            const finSplit = art.nm_id === -1 && !(m.key === 'delivery_sum' && _mp() === 'ozon') ? _finDef(m.key) : (art.nm_id > 0 && (m.key === 'delivery_sum' || m.key === 'penalty_sum') && _mp() !== 'ozon' ? FIN_SPLITS[m.key] : null);
            const splittable = m.key === 'orders_count' || m.key === 'sales_count' || !!finSplit;
            const splitOpen = splittable && _splitOpen.has(m.key);
            const splitHint = finSplit ? `Показать по видам: ${finSplit.hint}` : 'Показать по складам: WB (FBO) и продавца (FBS)';
            const tgKey = splittable ? null : (m.key === 'wb_commission' ? 'comm_pct' : (m.key === 'acquiring_sum' ? 'acq_pct' : (m.key === 'net_payout' && art.nm_id !== -1 ? 'unit_rows' : null)));
            const tgHint = { comm_pct: 'Показать процент комиссии', acq_pct: 'Показать процент эквайринга', unit_rows: 'Показать на единицу: к выводу, логистика, хранение, реклама' };
            const opx = m.key === 'op_expense' ? _opxRows(art, cols, firstDayIdx) : '';
            const labelHtml = tgKey
                ? `<span class="rnp-split-toggle" onclick="RNP.toggleSplit('${tgKey}')" title="${tgHint[tgKey]}">${m.label} <i class="rnp-split-arrow">${_splitOpen.has(tgKey) ? '▾' : '▸'}</i></span>`
                : splittable
                ? `<span class="rnp-split-toggle" onclick="RNP.toggleSplit('${m.key}')" title="${splitHint}">${m.label} <i class="rnp-split-arrow">${splitOpen ? '▾' : '▸'}</i></span>`
                : opx
                ? `<span class="rnp-split-toggle" onclick="RNP.toggleSplit('opx_closed')" title="Показать, куда ушло">${m.label} <i class="rnp-split-arrow">${_splitOpen.has('opx_closed') ? '▸' : '▾'}</i></span>`
                : m.label;
            let out = `<tr class="${rowCls}">
              <td class="rnp-metric-col${m.bold ? ' rnp-metric-bold' : ''}${m.hero ? ' rnp-metric-hero' : ''}"${METRIC_HELP[m.key] ? ` data-rnp-help="${m.key}"` : ''}>
                ${labelHtml}
              </td>
              <td class="rnp-spark-col">${spark}</td>${cells}
            </tr>`;
            if (splitOpen) out += _splitSubRows(m, cols, firstDayIdx);
            if (opx && !_splitOpen.has('opx_closed')) out += opx;
            return out;
        }).join('');
        return hdr + rows;
    }

    // ─── EXCEL SELECTION MODE ─────────────────────────────────────────────────
    // Старая панель «Выделено · Сумма» заменена общим модулем rnp-selection.js (среднее, количество, сумма, мин, макс).
    function _selectionBarHTML() { return ''; }

    function _parseCellNumber(text) {
        if (!text) return null;
        const s = String(text).replace(/\s/g, '').replace(',', '.').replace(/%$/, '');
        const n = parseFloat(s);
        return isNaN(n) ? null : n;
    }

    function _clearSelection() {
        document.querySelectorAll('.rnp-cell-selected').forEach(el => el.classList.remove('rnp-cell-selected'));
        _selAnchor = null;
        _selEnd = null;
        _updateSelectionSum();
    }

    function _cellCoords(td) {
        if (!td?.dataset?.rnpValue) return null;
        return { row: parseInt(td.dataset.rnpRow, 10), col: parseInt(td.dataset.rnpColIdx, 10) };
    }

    function _applySelectionRange() {
        document.querySelectorAll('.rnp-cell-selected').forEach(el => el.classList.remove('rnp-cell-selected'));
        if (_selAnchor == null || _selEnd == null) return;
        const r0 = Math.min(_selAnchor.row, _selEnd.row);
        const r1 = Math.max(_selAnchor.row, _selEnd.row);
        const c0 = Math.min(_selAnchor.col, _selEnd.col);
        const c1 = Math.max(_selAnchor.col, _selEnd.col);
        document.querySelectorAll('td[data-rnp-value]').forEach(td => {
            const r = parseInt(td.dataset.rnpRow, 10);
            const c = parseInt(td.dataset.rnpColIdx, 10);
            if (r >= r0 && r <= r1 && c >= c0 && c <= c1) td.classList.add('rnp-cell-selected');
        });
        _updateSelectionSum();
    }

    function _updateSelectionSum() {
        const bar = document.getElementById('rnp-selection-bar');
        if (!bar) return;
        const cells = [...document.querySelectorAll('td.rnp-cell-selected')];
        if (!cells.length || !_editMode) {
            bar.classList.add('hidden');
            return;
        }
        bar.classList.remove('hidden');
        const nums = cells.map(td => parseFloat(td.dataset.rnpValue) || _parseCellNumber(td.textContent)).filter(n => n != null && !isNaN(n));
        const countEl = document.getElementById('rnp-sel-count');
        const sumEl = document.getElementById('rnp-sel-sum');
        if (countEl) countEl.textContent = String(cells.length);
        if (sumEl) sumEl.textContent = nums.length
            ? nums.reduce((a, b) => a + b, 0).toLocaleString('ru', { maximumFractionDigits: 2 })
            : '—';
    }

    function _applyEditMode() {
        document.querySelectorAll('.rnp-edit-mode-btn').forEach((btn) => {
            btn.classList.toggle('is-on', _editMode);
            btn.classList.toggle('active', _editMode);
        });
        document.querySelectorAll('.rnp-sheet-table').forEach(t => {
            t.classList.toggle('rnp-sheet-table--edit-mode', _editMode);
        });
        if (!_editMode) _clearSelection();
        else _updateSelectionSum();
    }

    function _bindSelectionHandlers() {
        return; // выделение теперь в rnp-selection.js
        if (_selectionHandlersBound) return;
        _selectionHandlersBound = true;
        let dragging = false;
        document.addEventListener('mousedown', e => {
            if (!_editMode) return;
            const td = e.target.closest('td[data-rnp-value]');
            if (!td) return;
            e.preventDefault();
            dragging = true;
            _selAnchor = _selEnd = _cellCoords(td);
            _applySelectionRange();
        });
        document.addEventListener('mouseover', e => {
            if (!dragging || !_editMode) return;
            const td = e.target.closest?.('td[data-rnp-value]');
            if (!td) return;
            _selEnd = _cellCoords(td);
            _applySelectionRange();
        });
        document.addEventListener('mouseup', () => { dragging = false; });
    }

    function _afterTableRender() {
        _bindNotePop();
        _applyEditMode();
        _updateEditModeBtn();
        _syncFrozenPane(document.getElementById('rnp-root') || document);
        if (_phoneStockOpen) {
            _bindStockPop();
            requestAnimationFrame(() => _placeStockPop());
        }
    }

    function _updateEditModeBtn() {
        document.querySelectorAll('.rnp-edit-mode-btn').forEach((btn) => {
            btn.classList.toggle('is-on', _editMode);
            btn.classList.toggle('active', _editMode);
            btn.title = _editMode ? 'Готово' : 'Редактировать';
            btn.setAttribute('aria-label', btn.title);
            btn.innerHTML = _editSvg();
        });
        document.querySelectorAll('.rnp-ph2-edit').forEach((btn) => {
            btn.classList.toggle('is-on', _editMode);
            btn.classList.toggle('active', _editMode);
        });
    }

    function toggleEditMode() {
        _editMode = !_editMode;
        try { sessionStorage.setItem('rnp_edit_mode', _editMode ? '1' : '0'); } catch (e) {}
        _applyEditMode();
        _updateEditModeBtn();
        _bindCatDnd();
        _refreshTabsBar();
    }

    // ─── PUBLIC API ───────────────────────────────────────────────────────────
    /** Fast path: DB + RPC only — never awaits wb-proxy (photos, content_cards, ads). */
    async function initCore(supabase, cabId, proxyFn, opts) {
        await Promise.resolve();
        const prevCab = _cab;
        if (prevCab && prevCab !== cabId) _saveCabinetCache(prevCab);
        const gen = ++_initGen;
        _db = supabase; _cab = cabId;
        if (typeof proxyFn === 'function') _callProxy = proxyFn;
        if (opts?.userEmail) _userEmail = opts.userEmail;
        if (_setCab !== cabId) _resetSettings(cabId);
        _clearCabinetState();
        _restoreCabinetCache(cabId);
        _hydratePhotoCacheFromStorage();
        _hydratePhotoCacheFromDom();
        _sectionView = 'all'; // выбор секций убран из интерфейса
        try { _editMode = sessionStorage.getItem('rnp_edit_mode') === '1'; } catch (e) {}
        _bindSelectionHandlers();
        // Настройки и артикулы не зависят друг от друга — грузим вместе (раньше шли по очереди).
        await Promise.all([_loadSettings(cabId, gen), _loadArticles(cabId, gen)]);
        if (_isStaleInit(gen, cabId)) return;
        _hydratePhotoCacheFromArticles();
        _hydratePhotoCacheFromDom();
        await _bootstrapCabinetIfNeeded();
        if (_isStaleInit(gen, cabId)) return;
        _hydratePhotoCacheFromStorage();
        _hydratePhotoCacheFromArticles();
        // Новые артикулы (появились заказы по новому nm_id) — догружаем в фоне
        // после первого рендера, чтобы не задерживать открытие таблицы.
        setTimeout(() => {
            if (_cab !== cabId) return;
            _syncNewArticles(cabId).catch(e => console.warn('[RNP] new articles:', e.message));
            _ensureCardGroups(cabId).catch(e => console.warn('[RNP] card groups:', e.message));
        }, 2500);
    }

    // Подтягиваем из WB imtID, название карточки и предмет — для групп «как в карточке WB». Раз за сессию на кабинет.
    const _cardSyncDone = new Set();
    async function _ensureCardGroups(cabId) {
        if (!_callProxy || window.NrViewer?.on || _cardSyncDone.has(cabId)) return;
        if (!_articles.some(a => a.is_active && !a.imt_id)) return;
        _cardSyncDone.add(cabId);
        const r = await _callProxy('rnp_sync_cards', {}, cabId);
        if (!r?.updated || _cab !== cabId) return;
        await _loadArticles(cabId);
        if (_cab === cabId && _wbGroupsOn()) _refreshTabsBar();
    }

    function _startBackgroundEnrichment() {
        // Delay wb-proxy enrichment so opening RNP doesn't race dashboard
        // finance_report / other tabs — WB Content API 429 is per seller token.
        setTimeout(() => {
            if (_cab !== (window.currentCabinetId || _cab)) return;
            _backfillSellerArticlesFromDb().catch(e => console.warn('[RNP] seller backfill:', e.message));
        }, 8000);
        setTimeout(() => {
            if (_cab !== (window.currentCabinetId || _cab)) return;
            _preloadPhotosBackground(_articles.filter(a => a.is_active)).catch(e => {
                console.warn('[RNP] photo preload:', e.message);
                _wbEnrichmentDegraded = true;
            });
        }, 14000);
    }

    function ensureReady(supabase, cabId, proxyFn, opts) {
        if (supabase) _db = supabase;
        if (cabId && cabId !== _cab) {
            // Смена кабинета: старые артикулы/кэши убираем синхронно, до любого
            // рендера — иначе первый openMain рисует артикулы прошлого кабинета.
            if (_cab) _saveCabinetCache(_cab);
            _abortPendingLoad();
            _mainRenderGen++;
            _clearCabinetState();
            window._rnpLoadedForCabinet = null;
        }
        if (cabId) _cab = cabId;
        if (typeof proxyFn === 'function') _callProxy = proxyFn;
        if (opts?.userEmail) _userEmail = opts.userEmail;
        if (!_db || !_cab) return;
        if (_initInflight && _initInflightCab === cabId) return;
        // Кабинет уже инициализирован — повторный ensureReady (bootRnpTab дёргает
        // его из нескольких мест) не должен заново чистить и грузить всё.
        if (_initDoneCab === cabId && _articlesCab === cabId) return;
        _initDoneCab = null;
        _initInflightCab = cabId;
        _initInflight = initCore(supabase, cabId, proxyFn, opts)
            .then(() => {
                if (_cab === cabId) _initDoneCab = cabId;
                _startBackgroundEnrichment();
                // Если вкладка уже открыта, а таблицы ещё нет (initCore шёл дольше,
                // чем рендер ждал) — дорисовываем сами, не надеясь на ретраи снаружи.
                const tab = document.getElementById('tab-rnp');
                if (tab && (tab.classList.contains('active') || document.getElementById('nr-early-tab-style'))
                    && _cab === cabId && !_rnpMainRendered()) {
                    openMain(true).catch(e => console.warn('[RNP] openMain after init:', e.message));
                }
            })
            .catch(e => console.warn('[RNP] initCore:', e.message))
            .finally(() => {
                if (_initInflightCab === cabId) {
                    _initInflight = null;
                    _initInflightCab = null;
                }
            });
    }

    async function init(supabase, cabId, proxyFn, opts) {
        ensureReady(supabase, cabId, proxyFn, opts);
        if (_initInflight) {
            await Promise.race([
                _initInflight,
                new Promise(r => setTimeout(r, 8000)),
            ]);
        }
    }

    let _overlayKeyBound = false;

    function _photoLightboxOpen() {
        return !!document.getElementById('rnp-photo-lightbox')?.classList.contains('is-open');
    }

    function _settingsOverlayOpen() {
        return !!document.getElementById('rnp-settings-overlay')?.classList.contains('is-open');
    }

    function _bindOverlayKeydown() {
        if (_overlayKeyBound) return;
        document.addEventListener('keydown', _onOverlayKeydown);
        _overlayKeyBound = true;
    }

    function _unbindOverlayKeydown() {
        if (_photoLightboxOpen() || _settingsOverlayOpen()) return;
        document.removeEventListener('keydown', _onOverlayKeydown);
        _overlayKeyBound = false;
    }

    function _onOverlayKeydown(e) {
        if (e.key !== 'Escape') return;
        if (_photoLightboxOpen()) {
            closePhoto();
            return;
        }
        if (_settingsOverlayOpen()) closeSettings();
    }

    function _largePhotoSrc(src) {
        const u = String(src || '');
        if (!u || u.startsWith('data:')) return u;
        return u.replace(/\/images\/(?:tm|c246x328|c516x688)\//, '/images/big/');
    }

    function openPhoto(el) {
        const node = el && el.nodeType === 1 ? el : null;
        const img = node?.tagName === 'IMG' ? node : node?.querySelector?.('img');
        const src = img?.currentSrc || img?.src;
        if (!src || src.startsWith('data:')) return;
        const overlay = document.getElementById('rnp-photo-lightbox');
        const big = document.getElementById('rnp-photo-lightbox-img');
        if (!overlay || !big) return;
        if (overlay.parentElement !== document.body) document.body.appendChild(overlay);
        const large = _largePhotoSrc(src);
        let usedFallback = false;
        big.onerror = () => {
            if (usedFallback || large === src) return;
            usedFallback = true;
            big.src = src;
        };
        big.src = large;
        overlay.classList.add('is-open');
        _bindOverlayKeydown();
    }

    function closePhoto() {
        const overlay = document.getElementById('rnp-photo-lightbox');
        const big = document.getElementById('rnp-photo-lightbox-img');
        if (overlay) overlay.classList.remove('is-open');
        if (big) {
            big.onerror = null;
            big.removeAttribute('src');
        }
        _unbindOverlayKeydown();
    }

    function _onSettingsKeydown(e) {
        _onOverlayKeydown(e);
    }

    function closeSettings() {
        const overlay = document.getElementById('rnp-settings-overlay');
        if (overlay) overlay.classList.remove('is-open');
        document.body.classList.remove('rnp-settings-open');
        _unbindOverlayKeydown();
        if (_settingsDirtyBehindModal) {
            _settingsDirtyBehindModal = false;
            _refreshRnpAfterArticleToggle();
        }
    }

    function closePlanFact() {
        if (window.RnpPlanFact) window.RnpPlanFact.close();
    }

    function _planFactArticles() {
        const articles = [];
        _groupByCategory(_rnpVisibleArticles()).forEach(([cat, list]) => {
            list.forEach((a) => {
                articles.push({ nm_id: a.nm_id, name: _sellerArticle(a), cat, photo: _cachedPhotoUrl(a, 1) || '' });
            });
        });
        return articles;
    }

    /** Период дошёл до вчера или дальше: добавляем следующую неделю, чтобы был виден план. */
    function _planFactRange() {
        const ahead = _wbAddDays(_wbTodayStr(), 7), live = _extRange.to >= _wbAddDays(_wbTodayStr(), -1);
        return { from: _extRange.from, to: live && _extRange.to < ahead ? ahead : _extRange.to };
    }
    function _planFactWeeks() {
        const P = window.RnpPlanFact;
        if (!_extRange) return P.weeksForMonth(_viewMonthKey());
        const r = _planFactRange();
        return P.weeksForRange(r.from, r.to);
    }
    /** Только дни показанных недель: в памяти лежит больше года, и копия всех строк держала экран сотни миллисекунд. */
    function _planFactDaily(articles) {
        const daily = {}, dates = _planFactWeeks().flatMap((w) => w.dates);
        (articles || []).forEach((a) => {
            const map = _dataCache[a.nm_id] || {}, out = daily[a.nm_id] = {};
            dates.forEach((d) => {
                const row = map[d] && _withFunnelOrders(map[d]);
                // Заказы дня — число из воронки WB, как в «Динамике продаж» и во вкладках РНП.
                if (row) out[d] = { fact_orders: row.orders_count, orders_count: row.orders_count, sales_count: row.sales_count };
            });
        });
        return daily;
    }

    // loading: цифр за период в кэше нет, каркас рисуется сразу, а числа размыты, пока идёт загрузка.
    function _paintPlanFact(loading) {
        if (!window.RnpPlanFact) return;
        const articles = _planFactArticles();
        window.RnpPlanFact.open({
            articles,
            daily: _planFactDaily(articles),
            plans: _planCache,
            monthKey: _viewMonthKey(), ...(_extRange ? _planFactRange() : {}), // недели берём из даты в шапке
            host: document.getElementById('rnp-pfp-host'),
            today: _wbTodayStr(), loading: !!loading,
        });
    }

    // Есть ли в кэше настоящие цифры по заказам за период (тогда показываем их сразу, без размытия).
    function _planFactHasCache(from, to) {
        return _planFactArticles().some((a) => {
            const m = _dataCache[a.nm_id] || _dataCache[String(a.nm_id)] || {};
            return Object.keys(m).some((d) => d >= from && d <= to);
        });
    }

    // «Планирование»: все планы по неделям в одном окне; значение недели пишется на 7 дней в rnp_plans.
    async function refreshPlans() {
        const cal = _buildCalendar();
        const all = _calAllDates(cal);
        if (!all.length) return;
        await _loadPlans(all[0], all[all.length - 1]);
        await _renderActiveTable();
    }

    function openPlanning() {
        if (!window.NrPlanning || !_db || !_cab) return;
        closeSettings();
        if (typeof showTab === 'function') showTab('rnp-planning');
        window.NrPlanning.open({
            host: document.getElementById('rnp-plp-host'), facts: getWeekFacts,
            db: _db, cabinetId: _cab, articles: _planFactArticles(), monthKey: _viewMonthKey(),
            onSaved: () => { refreshPlans().catch(() => {}); },
        });
    }

    // Факт по неделям для листа «Планирование»: заказы, продажи, к перечислению и ЧП (по финотчёту WB, в сомах) на каждую неделю пн–вс
    async function getWeekFacts(nms, from, to) {
        await _mergePlanFactRange(from, to);
        const out = {};
        (nms || []).forEach((nm) => {
            const art = _articles.find((a) => String(a.nm_id) === String(nm));
            const map = _dataCache[nm] || {};
            const per = {};
            Object.keys(map).forEach((date) => {
                if (date < from || date > to) return;
                const d = _derive(map[date], art);
                if (!d) return;
                const ws = _weekStartStr(date);
                const w = per[ws] || (per[ws] = { orders: 0, sales: 0, pay: 0, profit: 0 });
                w.orders += Number(d.orders_count) || 0; w.sales += Number(d.sales_count) || 0;
                w.pay += Number(d.to_transfer) || 0; w.profit += Number(d.profit) || 0;
            });
            out[nm] = per;
        });
        return out;
    }

    async function openPlanFact() {
        if (!window.RnpPlanFact) return;
        closeSettings();
        if (typeof showTab === 'function') showTab('rnp-planfact');
        await _refreshPlanFactPage();
    }

    // Рисует План/факт сразу из кэша, затем подтягивает недели выбранного месяца и дорисовывает без смены каркаса.
    async function _refreshPlanFactPage() {
        if (!window.RnpPlanFact) return;
        const weeks = _planFactWeeks();
        const from = weeks[0] && weeks[0].start;
        const to = weeks.length ? weeks[weeks.length - 1].end : '';
        _paintPlanFact(!!from && !!to && !_planFactHasCache(from, to));
        if (!from || !to || !_db || !_cab) return;
        try {
            await _mergePlanFactRange(from, to);
        } catch (e) {
            console.warn('[RNP] plan-fact range:', e && e.message);
        }
        const pfHost = document.getElementById('rnp-pfp-host'), pfCab = _cab;
        const pfFail = !!window.NrUi && !_planFactHasCache(from, to) && (_partialFetch.has('rnp_daily_data') || _articlesErr === _cab);
        _paintPlanFact(false);
        // Список прочитан, а активных товаров нет: говорим об этом, а не держим плашки вечно
        if (!pfFail && pfHost && _articlesCab === _cab && _articlesErr !== _cab && !_planFactArticles().length) {
            pfHost.innerHTML = '<div class="p-10 text-center"><h3 class="text-lg font-bold mb-2">Нет активных артикулов</h3><p class="text-sm mb-5" style="color:var(--text-muted)">Включите товары в «РНП – Общий», и план появится здесь.</p><button type="button" class="px-5 py-2.5 rounded-xl text-sm font-bold" style="background:var(--accent);color:var(--on-accent,#fff)" onclick="NrNav.go(\'rnp\',\'rnp\')">Открыть РНП</button></div>';
        }
        if (pfFail) NrUi.failOver(pfHost, 'planfact', async () => {
            if (_cab !== pfCab || !document.querySelector('#tab-rnp-planfact.active')) return;
            if (_articlesErr === _cab) await _loadArticles(_cab);
            await _refreshPlanFactPage();
        });
        else if (window.NrUi) NrUi.failOff(pfHost, 'planfact');
    }

    async function openSettings(opts) {
        const overlay = document.getElementById('rnp-settings-overlay');
        const el = _settingsHost();
        if (!el) return;
        if (overlay) {
            if (overlay.parentElement !== document.body) document.body.appendChild(overlay);
            overlay.classList.add('is-open');
            if (typeof window !== 'undefined' && window.NrWin) window.NrWin.bind(overlay);
        }
        document.body.classList.add('rnp-settings-open');
        _bindOverlayKeydown();
        if (!_db || !_cab) {
            el.innerHTML = `<div class="p-10 text-center" style="color:var(--text-muted)">
              <p class="mb-4">Кабинет не инициализирован.</p>
              <button type="button" class="rnp-action-btn" onclick="RNP.openSettings()">Повторить</button>
            </div>`;
            return;
        }
        if (_initInflight) {
            await Promise.race([
                _initInflight,
                new Promise(r => setTimeout(r, 8000)),
            ]);
        }
        const next = { ...(opts || {}) };
        if (next.preserveScroll == null && _settingsShellReady()
            && document.querySelector('.rnp-settings-groups')) next.preserveScroll = true;
        _renderSettings(next);
    }

    let _mainInflight = null;
    let _mainInflightCab = null;
    async function openMain(force) {
        const el = document.getElementById('tab-rnp');
        if (!el) return;
        if (!_db || !_cab) {
            _setRnpTabState('error', 'Кабинет не инициализирован. Обновите страницу.');
            return;
        }
        // Старт дашборда дёргает openMain из 3–4 мест почти одновременно; каждый
        // вызов раньше запускал полную загрузку и обгонял предыдущий — в итоге
        // ни один не дорисовывал таблицу. Один рендер на кабинет за раз.
        if (_mainInflight && _mainInflightCab === _cab) return _mainInflight;
        const stuck = _rnpIsLoading();
        const mounted = document.querySelector('#tab-rnp .rnp-workspace');
        if (!force && !stuck && mounted && _rnpMainRendered() && window._rnpLoadedForCabinet === _cab) return;
        const cab = _cab;
        _mainInflightCab = cab;
        _startFirstBusy();
        if (!_rnpMainRendered()) _showFirstSkeleton();
        _mainInflight = (async () => {
            try {
                if (_initInflight && !_articles.length) {
                    await Promise.race([
                        _initInflight,
                        new Promise(r => setTimeout(r, 12000)),
                    ]);
                }
                await _renderMain();
            } catch (e) {
                console.error('[RNP] openMain:', e);
                _setRnpTabState('error', e.message || 'Ошибка открытия РНП');
            } finally {
                document.querySelectorAll('#tab-rnp .rnp-first-skel').forEach((n) => n.remove());
                if (!window._rnpBusyLate) _endFirstBusy();
                try { document.dispatchEvent(new Event('nr-rnp-summary-ready')); } catch (e) { /* без обновления сводки */ }
                if (_mainInflightCab === cab) {
                    _mainInflight = null;
                    _mainInflightCab = null;
                }
            }
        })();
        return _mainInflight;
    }

    function _bindArticleSwipe(root) {
        const panel = (root || document).querySelector('.rnp-article-panel--phone');
        if (!panel || panel.dataset.swipeBound === '1') return;
        panel.dataset.swipeBound = '1';
        let x0 = 0, y0 = 0, t0 = 0;
        panel.addEventListener('touchstart', (e) => {
            const t = e.changedTouches[0];
            x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
        }, { passive: true });
        panel.addEventListener('touchend', (e) => {
            const t = e.changedTouches[0];
            const dx = t.clientX - x0;
            const dy = t.clientY - y0;
            if (Date.now() - t0 > 700) return;
            if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
            const ids = _rnpVisibleArticles().map(a => a.nm_id);
            const i = ids.indexOf(_activeNm);
            if (i < 0) return;
            const next = dx < 0 ? ids[i + 1] : ids[i - 1];
            if (next != null) pick(next);
        }, { passive: true });
    }

    function pick(nmId, group) {
        // Смена вкладки (Общий, группа, артикул, «по артикулам») идёт сразу, без шторки и затемнения (владелец, 3 декабря 2026):
        // шторка нужна только при смене площадки WB / Ozon / Вместе (nr-nav.js, NrMp).
        return _pickInner(nmId, group);
    }
    /* ───── Готовые виды в памяти: «Общий», «по артикулам», «Логистика» (от владельца, 28 декабря 2026: «страница с задержкой выходит») ─────
     * Уходим с вида: его таблица снимается со страницы целиком и ждёт. Возвращаемся: встаёт тем же кадром, цифры сверяются следом.
     * «По артикулам» готовится заранее, пока человек читает «Общий». Подходит только своя таблица: кабинет, площадка, период, выбор. */
    const _viewKeep = {};
    const _viewKey = () => _activeNm === GENERAL_TAB || _colView() ? _activeNm + '|' + (_cab || '') + '|' + _mp() + '|' + (_extRange ? _extRange.from + _extRange.to : '') : '';
    const _viewScroll = (body) => [body, body.querySelector('.rnp-table-scroll')].map(e => e ? [e.scrollTop, e.scrollLeft] : [0, 0]);
    function _viewStash(key) {
        const body = document.getElementById('rnp-sheet-body');
        if (!key || _loading || !body || body.getAttribute('data-rnp-cab') !== _cab || (body.getAttribute('data-rnp-mp') || 'wb') !== _mp()) return;
        const lock = body.getAttribute('data-rnp-lock') || '';
        if (lock.split('|')[0] !== key.split('|')[0] || !body.querySelector('.rnp-sheet-table') || body.querySelector('.nrs-wrap')) return;
        const at = _viewScroll(body), box = document.createDocumentFragment(), lazy = body.querySelector('tr.rnp-lazy-sec') ? _lazyPending : null;
        if (!lazy && body.querySelector('tr.rnp-lazy-sec')) return;
        while (body.firstChild) box.appendChild(body.firstChild);
        _viewKeep[key.split('|')[0]] = { key, lock, box, at, lazy };
    }
    function _viewRestore() {
        const body = document.getElementById('rnp-sheet-body'), key = _viewKey(), k = key && _viewKeep[key.split('|')[0]];
        if (!k || !body) return false;
        delete _viewKeep[key.split('|')[0]];
        const cal = _buildCalendar();
        if (k.key !== key || k.lock !== _sheetLockKey(cal)) return false;
        _cancelLazyFill();
        body.replaceChildren(k.box);
        body.setAttribute('data-rnp-lock', k.lock); body.setAttribute('data-rnp-mp', _mp());
        _markPaintedCab(body);
        const sc = body.querySelector('.rnp-table-scroll');
        [body, sc].forEach((e, i) => { if (e) { e.scrollTop = k.at[i][0]; e.scrollLeft = k.at[i][1]; } });
        if (k.lazy) { _lazyPending = k.lazy; _startLazyFill(body); }
        return true;
    }
    /** Заранее собираем «по артикулам» в стороне от страницы: только видимые строки, остальные дорисует _startLazyFill. */
    let _viewWarmT = 0;
    function _viewWarm() {
        if (_viewWarmT || _isPhone()) return;
        _viewWarmT = setTimeout(() => (window.requestIdleCallback || ((f) => setTimeout(f, 50)))(() => {
            _viewWarmT = 0;
            const body = document.getElementById('rnp-sheet-body'), id = String(BYART_TAB);
            if (_activeNm !== GENERAL_TAB || _loading || _viewKeep[id] || _lazyPending || !body || body.getAttribute('data-rnp-cab') !== _cab || !body.getClientRects().length) return;
            const was = _activeNm, active = _rnpVisibleArticles(), cal = _buildCalendar(); if (!active.length) return;
            _activeNm = BYART_TAB; _lazyRowsOn = true;
            try {
                const t = document.createElement('div');
                t.innerHTML = `<div class="rnp-table-scroll rnp-byart-wrap" id="rnp-table-wrap">${_buildByArtTableHTML(_viewArts(active), cal)}</div>`;
                const box = document.createDocumentFragment(); while (t.firstChild) box.appendChild(t.firstChild);
                _viewKeep[id] = { key: _viewKey(), lock: _sheetLockKey(cal), box, at: [[0, 0], [0, 0]], lazy: _lazyPending };
            } catch (e) { console.warn('[RNP] заготовка вида:', e); } finally { _lazyRowsOn = false; _lazyPending = null; _activeNm = was; }
        }, { timeout: 3000 }), 900);
    }
    async function _pickInner(nmId, group) {
        const wasView = _viewKey();
        _activeGroup = (nmId === GENERAL_TAB || nmId === 'general') && group ? String(group) : null;
        if (nmId === BYART_TAB) _activeNm = BYART_TAB;
        else if (nmId === LOGI_TAB) _activeNm = LOGI_TAB;
        else if (nmId === GENERAL_TAB || nmId === 'general') _activeNm = GENERAL_TAB;
        else if (nmId === SUMMARY_TAB || nmId === 'summary') _activeNm = GENERAL_TAB;
        else _activeNm = Number(nmId);
        if (_activeNm !== SUMMARY_TAB && _activeNm !== GENERAL_TAB && _activeNm !== BYART_TAB && _activeNm !== LOGI_TAB && _activeNm === _compareNm) _compareNm = null;
        _writeSavedActiveNm();
        try { if (_cab) localStorage.setItem(_selKey(), _isSel(_activeGroup) ? _activeGroup : ''); } catch (e) { /* без памяти */ }
        _updateTabHighlight(); // вкладки и фото подсвечиваются сразу, до перерисовки таблицы
        if (!_isPhone() && _viewKey() !== wasView) { _viewStash(wasView); if (_viewRestore()) { _updateTabHighlight(); const at = _activeNm; await new Promise(r => setTimeout(r, 280)); if (_activeNm !== at) return; } } // сверка цифр после анимации
        await _afterPaint();
        if (_isPhone()) _phoneKpiOpen = false;
        const body = document.getElementById('rnp-sheet-body');
        const swap = !!(body && _isPhone());
        // Приглушение на время смены артикула обязательно снимаем (даже при ошибке или повторном нажатии),
        // иначе экран на телефоне остаётся «мутным».
        const clearSwap = () => { if (body) body.classList.remove('rnp-sheet-body--swap'); };
        if (swap) {
            body.classList.add('rnp-sheet-body--swap');
            setTimeout(clearSwap, 1500);
            await new Promise(r => setTimeout(r, 140));
        }
        // Запоминаем положение прокрутки: после перерисовки таблица не должна прыгать вверх и вправо.
        const keepTop = body ? body.scrollTop : 0;
        const keepLeft = body ? body.scrollLeft : 0;
        try {
            await _renderActiveTable();
        } finally {
            if (swap) {
                body.scrollTop = keepTop;
                body.scrollLeft = keepLeft;
                requestAnimationFrame(clearSwap);
            }
        }
    }

    /** Лучший артикул группы по заказам за выбранный период («локомотив»). */
    function _hitArticle(cat) {
        const list = _rnpVisibleArticles().filter(a => _articleCategory(a) === cat);
        if (!list.length) return null;
        let cal = null;
        try { cal = _buildCalendar(); } catch (e) { return list[0]; }
        let best = list[0], bv = -1;
        list.forEach(a => {
            let v = 0;
            try { v = Number(_periodSummary(a, _dataCache[a.nm_id] || {}, cal).orders_count) || 0; } catch (e) {}
            if (v > bv) { bv = v; best = a; }
        });
        return best;
    }

    /** Нажатие на название группы на телефоне: открывает группу и выбирает её лучший артикул. */
    function pickHit(cat) {
        const a = _hitArticle(cat);
        if (!a) return;
        try {
            let map = {};
            try { map = JSON.parse(localStorage.getItem('rnp_collapsed_cats') || '{}'); } catch (e) {}
            if (map[cat]) { map[cat] = false; localStorage.setItem('rnp_collapsed_cats', JSON.stringify(map)); }
        } catch (e) {}
        _refreshTabsBar();
        return pick(a.nm_id);
    }

    function allBtn() { return _colView() ? _applyViewSel([]) : pick('general'); }
    async function pickGroup(cat) {
        const name = String(cat || '').trim();
        await pick('general', name || undefined);
        _refreshTabsBar();
    }

    async function syncArts() {
        const btn = document.getElementById('rnp-sync-btn');
        if (btn) btn.textContent = 'Загрузка…';
        try {
            await _syncFromOrders();
        } finally {
            if (btn) btn.textContent = 'Из заказов';
        }
        _renderSettings();
    }

    /** Кнопка «Обновить артикулы» в настройках: добавить новые (активными),
     *  ничего не удалять, перерисовать настройки и таблицу. */
    async function refreshArticles() {
        const btn = document.getElementById('rnp-refresh-arts-btn');
        if (btn) { btn.disabled = true; btn.textContent = 'Обновляем...'; }
        const cab = _cab;
        let added = 0;
        try {
            const fromCards = await _syncFromContentCards({
                silent: true, activateNew: true, activateCatalog: true, force: true,
            });
            const fromOrders = await _syncFromOrders({ silent: true, activateNew: true, prune: false });
            added = (fromCards.added || 0) + (fromOrders.added || 0);
            if (_cab === cab) await _loadArticles(cab);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Обновить артикулы'; }
        }
        if (_cab !== cab) return;
        _renderSettings({ preserveScroll: true });
        if (document.getElementById('tab-rnp')?.querySelector('.rnp-workspace')) {
            openMain(true).catch(() => {});
        }
        _nrDialog('Артикулы обновлены', added ? `Добавлено новых: ${added}` : 'Новых артикулов нет — список актуален.', 'success');
    }

    // ─── Синк финотчёта и хранения через edge-функцию rnp-finance-sync ────────
    // Единственная точка, где РНП инициирует запросы к WB. Все данные потом
    // читаются из БД. Хранение у WB — асинхронный отчёт, поэтому при
    // storage_pending повторяем вызов через 10 с (не больше нескольких раз).
    let _financeSyncInflight = false;
    async function syncFinance(opts = {}) {
        if (_financeSyncInflight || !_db || !_cab) return;
        _financeSyncInflight = true;
        const cab = _cab;
        const btn = document.getElementById('rnp-sync-finance-btn');
        const fresh = document.getElementById('rnp-freshness');
        const setMsg = (t) => { if (fresh) fresh.textContent = t; };
        if (btn) { btn.disabled = true; btn.textContent = 'Обновляем…'; }
        try {
            const body = { mode: 'sync', cabinet_id: cab, force: !!opts.force };
            if (opts.from) body.from = opts.from;
            if (opts.to) body.to = opts.to;
            setMsg('Финотчёт WB…');
            let { data, error } = await _db.functions.invoke('rnp-finance-sync', { body });
            if (error) throw new Error(await _fnErrorText(error));
            let r = data?.results?.[0];
            if (!r) throw new Error(data?.error || 'Пустой ответ синка');
            if (r.status === 'error') throw new Error(r.error || 'Ошибка синка');

            let tries = 0;
            while (r.storage_pending && tries < 8 && _cab === cab) {
                tries++;
                setMsg(`Хранение WB считается… (${tries})`);
                await new Promise(res => setTimeout(res, 10000));
                ({ data, error } = await _db.functions.invoke('rnp-finance-sync', {
                    body: { mode: 'status', cabinet_id: cab, from: r.from, to: r.to },
                }));
                if (error) break;
                r = data?.results?.[0] || r;
            }
            if (_cab !== cab) return;

            await _loadRnpData();
            if (document.getElementById('rnp-sheet-body')) await _renderActiveTable();
            const fin = r.finance?.rows ?? 0;
            const sto = r.storage?.rows ?? 0;
            const coef = Number(r.recompute?.coef || 0);
            const parts = [`финотчёт: ${fin} строк${r.finance?.cached ? ' (кэш)' : ''}`];
            parts.push(r.storage_pending ? 'хранение: ещё считается у WB, допишется при следующем обновлении'
                : r.storage?.skipped ? `хранение: пропущено (${r.storage.reason})`
                : `хранение: ${sto} строк${r.storage?.cached ? ' (кэш)' : ''}`);
            if (coef > 0 && coef !== 1) parts.push(`коэфф. сверки хранения ${coef.toFixed(4)}`);
            window.NrNotify?.push({
                title: 'WB синхронизирован',
                detail: `${r.from} — ${r.to}. ${parts.join('; ')}`,
                key: `rnp-fin-${cab}`,
            });
        } catch (e) {
            console.error('[RNP] syncFinance:', e);
            _nrDialog('Не удалось обновить из WB', String(e.message || e), 'error');
        } finally {
            _financeSyncInflight = false;
            if (btn) { btn.disabled = false; btn.textContent = 'Обновить из WB'; }
        }
    }

    async function _fnErrorText(error) {
        try {
            if (error?.context && typeof error.context.json === 'function') {
                const j = await error.context.json();
                if (j?.error) return j.error;
            }
        } catch (_) {}
        return error?.message || 'Ошибка вызова функции';
    }

    async function resyncArticles() {
        const cab = _cab;
        const fromCards = await _syncFromContentCards({
            silent: true, activateNew: true, activateCatalog: true, force: true,
        });
        if (_cab !== cab) return;
        const fromOrders = await _syncFromOrders({ silent: true, activateNew: true, prune: false });
        if (_cab !== cab || !((fromCards.added || 0) + (fromOrders.added || 0))) return;
        if (document.getElementById('tab-rnp')?.classList.contains('active')) openMain(true).catch(() => {});
        if (document.getElementById('rnp-settings-overlay')?.classList.contains('is-open')) _renderSettings({ preserveScroll: true });
    }

    let _settingsDirtyBehindModal = false;
    function _refreshRnpAfterArticleToggle() {
        // Пока открыто окно «Настройки РНП», панель вкладок и таблица за ним всё равно не видны —
        // на каждый переключатель (группа/артикул/«включить все») не нужно гонять их полную
        // перерисовку синхронно с кликом в модалке, это и давало ощущение «лагает». Один раз
        // досчитаем при закрытии окна (см. closeSettings).
        if (document.body.classList.contains('rnp-settings-open')) {
            _settingsDirtyBehindModal = true;
            return;
        }
        _refreshTabsBar();
        if (document.getElementById('tab-rnp')?.classList.contains('active')) {
            _renderActiveTable().catch(() => {});
        }
    }

    async function toggleArt(nmId) {
        const art = _articles.find(a => a.nm_id == nmId);
        if (!art) return;
        const next = !art.is_active;
        // Сразу показываем переключённым и перерисовываем — не ждём ответ базы.
        _patchSettingsToggleUi(nmId, next);
        _updateSettingsActiveCounts();
        if (!next && Number(_activeNm) === Number(nmId)) _activeNm = GENERAL_TAB;
        _refreshRnpAfterArticleToggle();
        const ok = await _updateArticle(nmId, { is_active: next });
        if (!ok) {
            // Не записалось — откатываем тумблер и счётчики обратно.
            _failToast('Артикул не удалось сохранить в базе, тумблер возвращён');
            _patchSettingsToggleUi(nmId, !next);
            _updateSettingsActiveCounts();
            _refreshRnpAfterArticleToggle();
        }
    }

    async function enableAll(on) {
        document.querySelectorAll('#rnp-settings-articles-tbody [data-toggle-nm]').forEach(btn => {
            _patchSettingsToggleUi(btn.getAttribute('data-toggle-nm'), on);
        });
        _updateSettingsActiveCounts();
        _refreshRnpAfterArticleToggle();
        const ok = await _setAllActive(on);
        if (!ok) {
            document.querySelectorAll('#rnp-settings-articles-tbody [data-toggle-nm]').forEach(btn => {
                const nmId = btn.getAttribute('data-toggle-nm');
                const art = _articles.find(a => a.nm_id == nmId);
                _patchSettingsToggleUi(nmId, art ? art.is_active : !on);
            });
            _updateSettingsActiveCounts();
            _refreshRnpAfterArticleToggle();
        }
    }

    // Правка артикула не записалась: прежнее значение уже возвращено, человек должен об этом узнать
    function _artSaved(ok) { if (!ok && !(window.NrViewer && window.NrViewer.on)) _failToast('База не приняла правку, введите ещё раз.'); }
    async function setCost(nmId, val) {
        _artSaved(await _updateArticle(nmId, { cost_price: parseFloat(val) || 0 }));
    }

    async function setLogisticsUnit(nmId, val) {
        _artSaved(await _updateArticle(nmId, { logistics_unit: parseFloat(val) || 0 }));
    }

    async function setOtherCosts(nmId, val) {
        const art = _articles.find(a => a.nm_id == nmId);
        const field = _otherCostsField(art);
        _artSaved(await _updateArticle(nmId, { [field]: parseFloat(val) || 0 }));
    }

    async function setCategory(nmId, val) {
        let v = (val || '').trim();
        if (v === '__new__') { _startNewCategoryInput(nmId); return; }
        _artSaved(await _updateArticle(nmId, { category: v }));
    }

    // Окно prompt() браузер блокирует в приложении и во вложенных окнах, поэтому новая группа
    // вводится прямо в ячейке: Enter или клик мимо — сохранить, Esc — отмена.
    function _startNewCategoryInput(nmId) {
        const sel = document.querySelector(`select[data-rnp-cat="${nmId}"]`);
        const cell = sel?.parentElement;
        if (!cell) return;
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 60;
        input.placeholder = 'Название группы';
        input.setAttribute('data-rnp-cat-new', String(nmId));
        input.style.cssText = 'width:130px;padding:2px 6px;border:1px solid var(--accent);border-radius:12px;background:var(--bg);color:var(--text-primary);font-size:11px;outline:none';
        let done = false;
        const finish = async (save) => {
            if (done) return;
            done = true;
            const name = input.value.trim();
            if (save && name) _artSaved(await _updateArticle(nmId, { category: name }));
            _renderSettings({ preserveScroll: true });
        };
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        });
        input.addEventListener('blur', () => finish(true));
        cell.replaceChildren(input);
        input.focus();
    }

    /** Задача 3: raw plan quantities are upserted straight into `rnp_plans`
     *  (one row per cabinet+nm_id+day), the same source of truth used by the
     *  "Планирование" tab — so edits made here show up there and vice versa. */
    async function savePlan(nmId, key, colKey, val) {
        const art = _articles.find(a => a.nm_id == nmId);
        if (!art || !_db || !_cab) return;
        const column = PLAN_KEY_TO_COLUMN[key];
        if (!column) return;
        // «15 000» и «1,5» пишут руками: без очистки parseFloat брал только «15» и «1»
        const raw = String(val == null ? '' : val).replace(/\s/g, '').replace(',', '.');
        const num = raw === '' ? null : (parseFloat(raw) || 0);

        if (!_planCache[nmId]) _planCache[nmId] = {};
        const was = (_planCache[nmId][colKey] || {})[column], cache = _planCache;
        _planCache[nmId][colKey] = { ...(_planCache[nmId][colKey] || {}), [column]: num };

        try {
            const { error } = await _db.from('rnp_plans').upsert({
                cabinet_id: _cab, nm_id: nmId, plan_date: colKey,
                [column]: num, updated_at: new Date().toISOString(),
            }, { onConflict: 'cabinet_id,nm_id,plan_date' });
            if (error) throw error;
        } catch (e) {
            // База не приняла: возвращаем прежнее число (если его не успели поправить ещё раз) и говорим об этом
            console.warn('[RNP] savePlan:', e.message);
            const day = cache === _planCache && _planCache[nmId] && _planCache[nmId][colKey];
            if (day && day[column] === num) day[column] = was === undefined ? null : was;
            _failToast('План не записан, введите ещё раз.');
        }

        if (_activeNm == nmId) await _renderActiveTable();
    }

    async function saveMeta(nmId, key, val) {
        const art = _articles.find(a => a.nm_id == nmId);
        if (!art) return;
        const manual_data = { ...(art.manual_data || {}), [key]: (val || '').trim() };
        _artSaved(await _updateArticle(nmId, { manual_data }));
    }

    async function savePhotoComment(nmId, idx, text) {
        const art = _articles.find(a => a.nm_id == nmId);
        if (!art) return;
        const md = { ...(art.manual_data || {}) };
        const slots = _gallerySlots(art);
        slots[idx] = { ...(slots[idx] || {}), comment: (text || '').trim(), large: idx === 2 };
        md.photo_gallery = slots;
        _artSaved(await _updateArticle(nmId, { manual_data: md }));
    }

    async function saveManual(nmId, key, val) {
        const art = _articles.find(a => a.nm_id == nmId);
        if (!art) return;
        const manual_data = { ...(art.manual_data || {}), [key]: parseFloat(val) || 0 };
        _artSaved(await _updateArticle(nmId, { manual_data }));
    }

    // Форма «Основные настройки» убрана из интерфейса (курсы — автоматически из НБКР, себестоимость — в «Товарах»).
    // Функция оставлена для совместимости и больше не затирает сохранённые параметры значениями по умолчанию.
    async function saveRnpOptions() {
        await _saveSettings({ options: { ..._settingsOptions(), hiddenGroups: _hiddenGroupList() } });
    }

    async function savePeriod(v) {
        await _saveSettings({ calcPeriod: parseInt(v) });
    }

    async function savePromo() {
        const v = document.getElementById('rnp-promo')?.value || '';
        await _saveSettings({ promotionToken: v });
        _renderSettings();
    }

    async function refresh(nmId) {
        await _syncToday(nmId);
        await _syncOrdersHistory(nmId);

        if (_callProxy) {
            await _syncFunnelHistory(nmId).catch(e => console.warn('[RNP] funnel skipped:', e.message));
            await _syncFinanceRange(nmId);
            await _syncAdStats(nmId).catch(e => console.warn('[RNP] ads skipped:', e.message));
        }

        _invalidateCache(nmId);
        await _loadDailyData(nmId);
        await _loadAllStocks([nmId]);
        if (_activeNm == nmId) await _renderActiveTable();
    }

    async function refreshAll() {
        const btn = document.getElementById('refresh-btn');
        const active = _articles.filter(a => a.is_active);
        if (!active.length) return;
        if (btn) btn.disabled = true;

        await _loadRnpData();
        _notesCache = {};
        await _loadNotes(active.map(a => a.nm_id));
        await _renderActiveTable();
        if (btn) { btn.disabled = false; }
    }

    // Причины удержаний/штрафов за период: строки финотчёта WB («Оказание услуг WB Продвижение, документ №…»).
    async function openDeductions(from, to, kind) {
        if (!_db || !_cab) return;
        const title = kind === 'penalty' ? 'Штрафы WB' : 'Прочие удержания WB';
        const period = from === to ? _ghDate(from) : `${_ghDate(from)} – ${_ghDate(to)}`;
        const body = _rnpModal(title, `${period} · весь кабинет · причины из финотчёта WB`, '<div class="rnp-gh-empty">Загрузка…</div>');
        try {
            const { data, error } = await _db.rpc('rnp_cabinet_deductions', { p_cabinet: _cab, p_from: from, p_to: to, p_kind: kind || 'deduction' });
            if (error) throw error;
            const rows = data || [];
            if (!rows.length) { body.innerHTML = '<div class="rnp-gh-empty">За этот период в финотчёте WB таких строк нет.</div>'; return; }
            const total = rows.reduce((x, r) => x + (Number(r.amount) || 0), 0);
            body.innerHTML = _ghKpis([['Итого', _ghNum(total), 'neg'], ['Строк', _ghNum(rows.reduce((x, r) => x + (Number(r.cnt) || 0), 0))]])
                + _ghTable(['Дата', 'Причина', 'Сумма'], rows.map(r => ({ cells: [_ghDate(r.d), _ghEsc(r.reason) + (r.cnt > 1 ? ` <i class="muted">× ${r.cnt}</i>` : ''), _ghNum(r.amount)] })))
                + '<div class="rnp-modal-note">Сам документ можно найти в кабинете WB: Финансы → Документы, по номеру из причины.</div>';
        } catch (e) {
            body.innerHTML = `<div class="rnp-gh-empty">Не удалось загрузить: ${_ghEsc(e?.message || e)}</div>`;
        }
    }

    // Порядковые номера ячеек (для выделения диапазона) должны идти в порядке DOM.
    function _renumberRnpRows(body) {
        let n = 0;
        body.querySelectorAll('[data-rnp-row]').forEach(td => { td.setAttribute('data-rnp-row', String(n++)); });
    }

    // Свернуть/развернуть секцию: правим только её строки в DOM, без пересборки всей таблицы.
    function _toggleSectionInPlace(nmId, sectionId, key) {
        const ctx = _secCtx;
        const body = document.getElementById('rnp-sheet-body');
        if (!ctx || String(ctx.nm) !== String(nmId) || !body) return false;
        const hdr = body.querySelector(`tr.rnp-section-hdr[data-sec="${sectionId}"]`);
        if (!hdr) return false;
        const sec = _sectionsForView().find(s => s.id === sectionId);
        if (!sec) return false;
        if (_collapsedSections.has(key)) {
            _collapsedSections.delete(key);
            _metricRowSeq = 0;
            const html = _renderSection(sec, ctx.cols, ctx.art, ctx.firstIdx);
            hdr.insertAdjacentHTML('beforebegin', html);
            hdr.remove();
            _renumberRnpRows(body);
            if (_editMode) _applyEditMode();
        } else {
            _collapsedSections.add(key);
            const first = hdr.firstElementChild;
            if (first) first.textContent = first.textContent.replace('▾', '▸');
            let next = hdr.nextElementSibling;
            while (next && !next.classList.contains('rnp-section-hdr') && !next.classList.contains('rnp-lazy-sec')) {
                const cur = next;
                next = next.nextElementSibling;
                cur.remove();
            }
        }
        _saveRnpShell();
        return true;
    }

    async function toggleSection(nmId, sectionId) {
        const key = `${nmId}:${sectionId}`;
        if (_toggleSectionInPlace(nmId, sectionId, key)) return;
        if (_collapsedSections.has(key)) _collapsedSections.delete(key);
        else _collapsedSections.add(key);
        await _afterPaint();
        await _renderActiveTable();
    }

    let _cabinetListenerBound = false;
    let _autoRefreshBound = false;

    let _prevMp = null;
    function _onMpChange() {
        const now = _mp();
        const prev = _prevMp || (now === 'wb' ? 'ozon' : 'wb');
        _prevMp = now;
        if (!_cab || prev === now) return;
        // 1. Прежнюю площадку запоминаем целиком: цифры, артикулы, готовая страница (шапка, склейки, остатки, метрики)
        try { _saveCabinetCache(_cab, prev); } catch (e) { /* без кэша загрузим заново */ }
        try { _saveRnpShellNow(prev); } catch (e) { /* без снимка нарисуем заново */ }
        _initGen++; _initDoneCab = null; _abortPendingLoad(); _mainRenderGen++;
        window._rnpLastLoadedAt = 0; _rnpGotFull = false; window._rnpLoadedForCabinet = null;
        _mainInflight = null; _mainInflightCab = null; _initInflight = null; _fetchInflight.clear();
        _clearCabinetState();
        // 2. Новую площадку берём из кэша (артикулы и цифры сразу), если она уже открывалась
        const cached = _restoreCabinetCache(_cab, now);
        if (document.querySelector('#tab-rnp.active')) {
            const el = document.getElementById('tab-rnp');
            // 3. Готовая страница этой площадки показывается сразу, как после обновления страницы, без пустого каркаса и поэтапных вспышек
            const shown = el ? _restoreRnpShell(el, _cab) : false;
            if (el && !el.querySelector('.rnp-workspace')) _setRnpWs(el, _workspaceChromeHtml([]));
            // 4. Свежие данные догружаем в фоне: артикулы и цифры параллельно, подставляются на место без перерисовки каркаса
            const fresh = _loadArticles(_cab).catch(() => {});
            if (cached && _articlesCab === _cab && _articles.length) { openMain(true); fresh.then(() => { if (_mp() === now) _refreshActiveFromFresh(); }); }
            else fresh.then(() => { if (_mp() === now) openMain(true); });
            void shown;
        } else if (document.querySelector('#tab-rnp-planfact.active, #tab-rnp-planning.active')) {
            // Листы плана рисуются по тем же артикулам: без этой загрузки после смены площадки оставался пустой лист
            const cab = _cab;
            _loadArticles(cab).catch(() => {}).then(() => {
                if (_cab !== cab || _mp() !== now) return;
                if (document.querySelector('#tab-rnp-planfact.active')) _refreshPlanFactPage();
                else if (document.querySelector('#tab-rnp-planning.active')) openPlanning();
            });
        }
    }
    // После того как артикулы пришли свежими: если список изменился, перерисовываем вкладку один раз
    function _refreshActiveFromFresh() {
        try { if (document.querySelector('#tab-rnp.active') && document.getElementById('rnp-sheet-body')) _renderActiveTable(); } catch (e) { /* остаётся прежняя */ }
    }
    document.addEventListener('nr-mp-change', _onMpChange);

    // Себестоимость, «в пути» и «в плане» вводят в «Товары → Остатки» (пишут в rnp_articles). РНП читал артикулы один раз при запуске и
    // показывал прежнюю (пустую) себестоимость, пока страницу не обновят: теперь после сохранения там артикулы перечитываются.
    let _artRefreshing = false;
    async function _refreshArticlesFresh() {
        if (_artRefreshing || !_db || !_cab) return;
        _artRefreshing = true;
        const cab = _cab;
        try {
            _noSnap = true; _fetchInflight.clear();
            await _loadArticles(cab);
        } catch (e) { /* остаются прежние артикулы */ } finally { _noSnap = false; _artRefreshing = false; }
        if (cab !== _cab) return;
        _metricsCache = new Map();
        window._rnpLoadedForCabinet = null;
        if (document.querySelector('#tab-rnp.active')) openMain(true);
    }
    document.addEventListener('nr-articles-changed', _refreshArticlesFresh);

    // В режиме Ozon все подписи про WB (комиссия, склад, баланс, подсказки, окна) называем Ozon: данные на странице Ozon, а слово «WB» вводит в заблуждение.
    const _pfOrig = new WeakMap();
    // при возврате на WB подписи Дашборда и РНП снова «WB»
    function _pfRestore(rootEl) {
        if (!rootEl) return;
        const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null); let n;
        while ((n = w.nextNode())) { if (_pfOrig.has(n)) { n.nodeValue = _pfOrig.get(n); _pfOrig.delete(n); } }
    }
    function _pfDom(rootEl) {
        if (_mp() !== 'ozon' || !rootEl) return;
        const re = /\bWB\b|(?<![А-Яа-яЁё])ВБ(?![А-Яа-яЁё])/g;
        const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
        let n;
        while ((n = w.nextNode())) {
            const p = n.parentNode && n.parentNode.nodeName;
            if (p === 'SCRIPT' || p === 'STYLE') continue;
            if (re.test(n.nodeValue)) { re.lastIndex = 0; if (!_pfOrig.has(n)) _pfOrig.set(n, n.nodeValue); n.nodeValue = n.nodeValue.replace(re, 'Ozon'); }
            re.lastIndex = 0;
        }
        rootEl.querySelectorAll('[title],[aria-label],[placeholder]').forEach((el) => {
            for (const a of ['title', 'aria-label', 'placeholder']) { const v = el.getAttribute(a); if (v && re.test(v)) { re.lastIndex = 0; el.setAttribute(a, v.replace(re, 'Ozon')); } re.lastIndex = 0; }
        });
    }
    let _pfT = 0;
    function _pfSoon() {
        if (_pfT || _mp() !== 'ozon') return;
        _pfT = setTimeout(() => { _pfT = 0; _pfDom(document.getElementById('tab-rnp')); _pfDom(document.getElementById('tab-dashboard')); _pfDom(document.getElementById('rnp-modal')); _pfDom(document.querySelector('.rnp-tip, .rnp-tooltip, #rnp-tip')); }, 120);
    }
    new MutationObserver(_pfSoon).observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('nr-mp-change', () => { if (_mp() !== 'ozon') { _pfRestore(document.getElementById('tab-dashboard')); _pfRestore(document.getElementById('tab-rnp')); } setTimeout(_pfSoon, 50); });

    // ── Дашборд: тот же каркас, что у WB. В режимах «Ozon» и «Вместе» подменяем только источники цифр:
    // dashboard_summary / dashboard_finance_rows / dashboard_finance_coverage берутся из ozon_dashboard_* (та же форма ответа).
    // «Вместе» складывает ответы WB и Ozon. Старый отдельный блок Ozon убирается.
    function _dashFailed(r) { return !!(r && r.error && !/^(42501|42883|42P01|PGRST20[25])$/.test(String(r.error.code || ''))); }
    function _dashMerge(name, wb, oz) {
        // Одна площадка не ответила: её отсутствие нельзя выдать за общий итог (и сохранить в память), это сбой, и его повторят.
        // Только «нет прав» и «нет такой функции» значат, что этой площадки у человека просто нет.
        if (_dashFailed(wb)) return wb;
        if (_dashFailed(oz)) return oz;
        if (!wb || wb.error || !wb.data) return oz && !oz.error ? oz : wb;
        if (!oz || oz.error || !oz.data) return wb;
        const a = wb.data, b = oz.data;
        if (name === 'dashboard_finance_rows') return { data: (a || []).concat(b || []), error: null };
        if (name === 'dashboard_finance_coverage') {
            const lo = (x, y) => (x && y ? (x < y ? x : y) : x || y), hi = (x, y) => (x && y ? (x > y ? x : y) : x || y);
            return { data: Object.assign({}, a, { from: lo(a.from, b.from), to: hi(a.to, b.to) }), error: null };
        }
        const o = Object.assign({}, a);
        ['stock_total', 'stock_fbo', 'stock_fbs'].forEach((k) => { o[k] = (Number(a[k]) || 0) + (Number(b[k]) || 0); });
        o.stock_by_warehouse = (a.stock_by_warehouse || []).concat(b.stock_by_warehouse || []).sort((x, y) => (y.qty || 0) - (x.qty || 0));
        ['cur', 'prev'].forEach((k) => { o[k] = { orders_count: (Number(a[k] && a[k].orders_count) || 0) + (Number(b[k] && b[k].orders_count) || 0), orders_sum: (Number(a[k] && a[k].orders_sum) || 0) + (Number(b[k] && b[k].orders_sum) || 0), returns_count: (Number(a[k] && a[k].returns_count) || 0) + (Number(b[k] && b[k].returns_count) || 0) }; });
        const by = {};
        (a.cur_daily || []).concat(b.cur_daily || []).forEach((d) => { const k = String(d.date).slice(0, 10); const t = by[k] || (by[k] = { date: k, sum: 0, count: 0, returns: 0 }); t.sum += Number(d.sum) || 0; t.count += Number(d.count) || 0; t.returns += Number(d.returns) || 0; });
        o.cur_daily = Object.keys(by).sort().map((k) => by[k]);
        return { data: o, error: null };
    }
    // «Вместе»: Ozon в сомах, WB в рублях; приводим Ozon к рублям по курсу сайта, чтобы суммы складывались верно (дашборд сам переводит в сомы)
    function _dashRate() { try { const v = Number(localStorage.getItem('nr_rub_kgs_v1')); return v > 0 ? v : 0; } catch (_) { return 0; } }
    function _dashScale(name, res) {
        const k = _dashRate(); if (!k || !res || res.error || !res.data) return res;
        const sc = (o, keys) => { const c = Object.assign({}, o); keys.forEach((x) => { if (c[x] != null) c[x] = Number(c[x]) / k; }); return c; };
        if (name === 'dashboard_finance_rows') return { data: res.data.map((r) => sc(r, ['retail_price', 'retail_price_withdisc_rub', 'retail_amount', 'ppvz_for_pay', 'delivery_rub', 'storage_fee', 'penalty', 'deduction', 'acquiring_fee'])), error: null };
        if (name === 'dashboard_summary') { const d = Object.assign({}, res.data); d.cur = sc(d.cur, ['orders_sum']); d.prev = sc(d.prev, ['orders_sum']); d.cur_daily = (d.cur_daily || []).map((x) => sc(x, ['sum'])); return { data: d, error: null }; }
        return res;
    }
    const _DASH_MAP = { dashboard_summary: 'ozon_dashboard_summary', dashboard_finance_rows: 'ozon_dashboard_finance_rows', dashboard_finance_coverage: 'ozon_dashboard_coverage' };
    function _dashOzArgs(args) { const o = Object.assign({}, args || {}); if ('p_cabinet_id' in o) { o.p_cabinet = o.p_cabinet_id; delete o.p_cabinet_id; } return o; }
    async function _dashOzonAds(cab, from, to) {
        try {
            // Готовые цифры по дням (dash_fin_daily, те же, что в «Финансах»); период не покрыт целиком: считаем отчётом
            const db = window.supabase || _db;
            const res = await db.from('dash_fin_daily').select('d,oz').eq('cabinet_id', cab).gte('d', from).lte('d', to).order('d', { ascending: true });
            let rows = !res.error && Array.isArray(res.data) ? res.data.map((x) => Object.assign({ date: x.d }, x.oz)) : [];
            if (!rows.length || String(rows[0].date).slice(0, 10) > from) rows = await _ozCall('ozon_finance_daily', { p_from: from, p_to: to }, null, cab);
            const byDay = {}; let spend = 0;
            (rows || []).forEach((r) => { const v = Number(r.ad_charged) || 0; spend += v; const d = String(r.date).slice(0, 10); byDay[d] = (byDay[d] || 0) + v; });
            return { spend, byDay };
        } catch (e) { console.warn("[dash] реклама Ozon:", e && e.message); return { spend: 0, byDay: {} }; }
    }
    window.NrDashMp = {
        _merge: _dashMerge,
        mode: () => _mp(),
        suffix: () => (_mp() === 'wb' ? '' : '~' + _mp()),
        wrap: function (sb) {
            if (!sb || sb.__nrMpWrapped) return; sb.__nrMpWrapped = true;
            const orig = sb.rpc.bind(sb);
            sb.rpc = function (name, args) {
                const mp = _mp();
                if (mp === 'wb' || !_DASH_MAP[name]) return orig(name, args);
                const oz = orig(_DASH_MAP[name], _dashOzArgs(args));
                if (mp === 'ozon') return oz;
                return Promise.all([orig(name, args), oz]).then((r) => _dashMerge(name, r[0], _dashScale(name, r[1])));
            };
        },
        ads: async function (cab, from, to, wbAds) {
            const mp = _mp(); if (mp === 'wb') return wbAds;
            const oz = await _dashOzonAds(cab, from, to);
            if (mp === 'ozon') return oz;
            const byDay = Object.assign({}, (wbAds && wbAds.byDay) || {});
            const k = _dashRate() || 1;
            Object.keys(oz.byDay).forEach((d) => { byDay[d] = (byDay[d] || 0) + oz.byDay[d] / k; });
            return { spend: ((wbAds && wbAds.spend) || 0) + oz.spend / k, byDay };
        },
        cost: async function (map, cab) {
            if (_mp() === 'wb') return map;
            try { const arts = await _ozCall('ozon_rnp_articles', {}, null, cab); const out = _mp() === 'ozon' ? {} : Object.assign({}, map); const k = _mp() === 'ozon' ? 1 : (_dashRate() || 1); (arts || []).forEach((a) => { if (Number(a.cost_price) > 0) out[String(a.nm_id)] = Number(a.cost_price) / k; }); return out; } catch (_) { return map; }
        },
    };
    function _mpDashRender() { const b = document.getElementById('nr-mp-dash'); if (b) b.remove(); }
    window.NrMpDash = { render: _mpDashRender };

    // ── Предзагрузка в фоне: после входа, пока человек ещё на дашборде, тихо прогреваем кэш устройства (nr-snap.js) по тем же
    // выгрузкам, что нужны РНП (артикулы, остатки, дневные данные за последний открытый период). К открытию РНП всё уже на месте.
    // Это только чтение базы: никакого экрана, карточки загрузки и запросов к WB. Включено без отдельной кнопки.
    const _PW_KEY = 'nr_rnp_pw_v1';
    function _pwRecord(table, filters) {
        if (table !== 'rnp_daily_data' || !_cab) return;
        try {
            let f = null, t = null;
            for (const x of (filters || [])) { if (x.column === 'date' && x.op === 'gte') f = x.value; if (x.column === 'date' && x.op === 'lte') t = x.value; }
            if (!f || !t) return;
            const today = _wbTodayStr(), d = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
            localStorage.setItem(_PW_KEY + '_' + _cab, JSON.stringify({ from: d(f, today), to: d(t, today) }));
        } catch (e) { /* без хранилища просто прогреем период по умолчанию */ }
    }
    const _pwAt = {};
    let _pwTimer = 0;
    async function _prewarm() {
        const cab = window.currentCabinetId, db = window.supabase || _db;
        if (!cab || !db || !window.NrSnap) return;
        const tab = document.getElementById('tab-rnp');
        if ((tab && tab.classList.contains('active')) || document.hidden) return;
        try { if (navigator.connection && navigator.connection.saveData) return; } catch (e) { /* ок */ }
        const k = cab + '|' + _mp();
        if (Date.now() - (_pwAt[k] || 0) < 10 * 60e3) return;
        _pwAt[k] = Date.now();
        const today = _wbTodayStr(), add = (s0, n) => new Date(Date.parse(s0) + n * 864e5).toISOString().slice(0, 10);
        let rec = null; try { rec = JSON.parse(localStorage.getItem(_PW_KEY + '_' + cab) || 'null'); } catch (e) { rec = null; }
        const from = add(today, rec && isFinite(rec.from) ? rec.from : -40), to = add(today, rec && isFinite(rec.to) ? rec.to : 0);
        const base = [{ op: 'eq', column: 'cabinet_id', value: cab }];
        const jobs = [['rnp_articles', base], ['wb_stocks', base], ['rnp_daily_data', base.concat([{ op: 'gte', column: 'date', value: from }, { op: 'lte', column: 'date', value: to }])]];
        for (const [t, fl] of jobs) {
            if ((tab && tab.classList.contains('active')) || document.hidden) return;
            try { await window.NrSnap.fetchRows(db, t, fl, '*'); } catch (e) { /* прогрев не должен ничего ломать */ }
            await new Promise((r) => setTimeout(r, 300));
        }
    }
    // Другая площадка: пока человек на дашборде или в WB, Ozon-цифры и фото артикулов тоже прогреваются в кэш устройства (ключи те же, что у _ozCall),
    // поэтому первое переключение на Ozon рисуется сразу, а не ждёт базу 3–4 секунды (владелец, 23 ноября 2026: «долгая загрузка фото и значений»).
    const _pwOzAt = {};
    function _pwCab() { try { return window.currentCabinetId || (typeof currentCabinetId !== 'undefined' && currentCabinetId) || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    async function _prewarmOzon() {
        const cab = _pwCab(), db = window.supabase || _db;
        if (!cab || !db || _mp() === 'ozon' || document.hidden) return;
        try { if (navigator.connection && navigator.connection.saveData) return; } catch (e) { /* ок */ }
        if (!document.querySelector('#nr-mp [data-mp="ozon"]:not(.is-na)')) return; // у кабинета нет Ozon
        if (Date.now() - (_pwOzAt[cab] || 0) < 10 * 60e3) return;
        _pwOzAt[cab] = Date.now();
        const today = _wbTodayStr(), add = (s0, n) => new Date(Date.parse(s0) + n * 864e5).toISOString().slice(0, 10);
        let rec = null; try { rec = JSON.parse(localStorage.getItem(_PW_KEY + '_' + cab) || 'null'); } catch (e) { rec = null; }
        // период как в РНП: последний открытый, а на новом устройстве месяц по вчерашний день (1-го числа это весь прошлый месяц)
        const mEnd = add(today, -1), mStart = mEnd.slice(0, 8) + '01';
        const from = rec && isFinite(rec.from) ? add(today, rec.from) : mStart, to = rec && isFinite(rec.to) ? add(today, rec.to) : mEnd;
        // прошлый период такой же длины (колонка сравнения месяца) тоже нужен для первой отрисовки
        const len = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1, pTo = add(from, -1), pFrom = add(pTo, -(len - 1));
        const jobs = [['ozon_rnp_articles', {}], ['ozon_stock_rows', {}], ['ozon_finance_daily', { p_from: from, p_to: to }], ['ozon_orders_daily', { p_from: from, p_to: to }], ['ozon_finance_daily', { p_from: pFrom, p_to: pTo }]];
        const mark = 'oz_' + cab, sig = from + '_' + to; let ok = true;
        if (_warmDone(mark, sig)) return;
        for (const [fn, args] of jobs) {
            if (document.hidden || _pwCab() !== cab || _mp() === 'ozon') return;
            try {
                const { data, error } = await db.rpc(fn, Object.assign({ p_cabinet: cab }, args));
                if (error || !Array.isArray(data)) { ok = false; continue; }
                try { localStorage.setItem(_ozCacheKey(fn, args, cab), JSON.stringify(data)); } catch (e) { /* места нет: прогрев пропускаем */ }
                if (fn === 'ozon_rnp_articles') data.slice(0, 80).forEach((r) => { if (r && r.photo_url) { const im = new Image(); im.decoding = 'async'; im.src = r.photo_url; } });
            } catch (e) { ok = false; /* прогрев не должен ничего ломать */ }
            await new Promise((r) => setTimeout(r, 400));
        }
        if (ok) _warmMark(mark, sig);
    }
    window.RNP_prewarmOzon = _prewarmOzon;
    function _pwSoon(ms) {
        clearTimeout(_pwTimer);
        _pwTimer = setTimeout(() => { const run = () => { _prewarm().catch(() => {}).then(() => _prewarmOzon()).catch(() => {}); }; if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 5000 }); else run(); }, ms);
    }
    window.addEventListener('load', () => _pwSoon(5000));
    document.addEventListener('cabinet-changed', () => _pwSoon(3000));
    window.RNP_prewarm = _prewarm;

    function _bindCabinetListener() {
        if (_cabinetListenerBound) return;
        _cabinetListenerBound = true;
        document.addEventListener('cabinet-changed', (e) => {
            const nextCab = (e && e.detail && e.detail.cabinetId) || window.currentCabinetId || null;
            _initGen++;
            _initDoneCab = null;
            _abortPendingLoad();
            _mainRenderGen++;
            window._rnpLastLoadedAt = 0;
            window._rnpLoadedForCabinet = null;
            // Список артикулов принадлежит прошлому кабинету — с этого момента
            // он считается пустым, пока не загрузим новый.
            _articlesCab = null;
            _paintedCab = null;
            _activeNm = null;
            if (nextCab) _cab = nextCab;
            const el = document.getElementById('tab-rnp');
            if (el) {
                const own = nextCab ? _readRnpKey(_rnpShellKey(nextCab)) : '';
                if (own && own.indexOf('rnp-workspace') >= 0) _setRnpWs(el, own);
                else _setRnpWs(el, _workspaceChromeHtml([]));
            }
            const settingsEl = _settingsHost();
            if (settingsEl && settingsEl.querySelector('.widget-card')) {
                settingsEl.innerHTML = `<div class="p-10 text-center" style="color:var(--text-muted)">
                  <div style="width:24px;height:24px;border:2px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin 0.8s linear infinite;margin:0 auto 12px"></div>
                  Загрузка настроек…
                </div>`;
            }
            if (typeof window.bootRnpTab === 'function') window.bootRnpTab(true);
        });
    }

    function _bindAutoRefresh() {
        if (_autoRefreshBound) return;
        _autoRefreshBound = true;

        document.addEventListener('rnp-reload-requested', async () => {
            const snapReq = _loadRequestId();
            const snapCab = _cab;
            let ok = false;
            try {
                ok = await _loadRnpRetry();
            } catch (e) {
                console.error('[RNP] reload:', e);
                if (!_isStaleLoad(snapReq, snapCab) && document.getElementById('rnp-sheet-body')) {
                    _setRnpSheetState('error', e.message);
                }
                return;
            }
            if (_isStaleLoad(snapReq, snapCab)) return;
            if (!document.getElementById('tab-rnp')?.classList.contains('active')) return;
            if (!ok) {
                _setRnpSheetState('empty');
                return;
            }
            if (document.getElementById('rnp-sheet-body')) {
                await _renderActiveTable();
            } else {
                await openMain();
            }
        });

        setInterval(() => {
            const rnpTab = document.getElementById('tab-rnp');
            if (rnpTab?.classList.contains('active') && !document.hidden) {
                document.dispatchEvent(new CustomEvent('rnp-reload-requested'));
            }
        }, 30 * 60 * 1000);

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) return;
            const rnpTab = document.getElementById('tab-rnp');
            if (!rnpTab?.classList.contains('active')) return;
            const stale = Date.now() - (window._rnpLastLoadedAt || 0) > 10 * 60 * 1000;
            if (stale) document.dispatchEvent(new CustomEvent('rnp-reload-requested'));
        });

    }

    let _plansListenerBound = false;

    /** Задача 3: live-update hook — the "Планирование" tab dispatches
     *  'rnp-plans-changed' after a successful save/batch-save, so RNP reloads
     *  its plan cache and re-renders (no manual copy step, no full page reload,
     *  no spinner/flicker — reuses the existing stale-aware render pipeline). */
    function _bindPlansListener() {
        if (_plansListenerBound) return;
        _plansListenerBound = true;
        document.addEventListener('rnp-plans-changed', async (ev) => {
            if (ev?.detail?.source === 'rnp' || ev?.detail?.source === 'rnp-copy') return;
            const snapReq = _loadRequestId();
            const snapCab = _cab;
            await _loadPlans();
            if (_isStaleLoad(snapReq, snapCab)) return;
            if (!document.getElementById('tab-rnp')?.classList.contains('active')) return;
            if (document.getElementById('rnp-sheet-body')) await _renderActiveTable();
        });
    }

    _bindCabinetListener();
    _bindBlurHold();
    _bindAutoRefresh();
    _bindPlansListener();
    document.addEventListener('rnp-wb-degraded', () => {
        _wbEnrichmentDegraded = true;
        const bar = document.getElementById('rnp-action-bar-wrap');
        if (bar && document.getElementById('tab-rnp')?.classList.contains('active')) {
            bar.innerHTML = _buildActionBar(_rnpVisibleArticles());
        }
    });
    // Retry boot if tab still stuck on initialization (e.g. loadCabinets delayed).
    let _bootAttempts = 0;
    function _retryRnpBoot() {
        if (_bootAttempts >= 8) return;
        _bootAttempts++;
        const tab = document.getElementById('tab-rnp');
        const visible = !!(tab && (tab.classList.contains('active') || document.getElementById('nr-early-tab-style')));
        if (visible) {
            const done = _rnpMainRendered();
            if (!done) {
                if (typeof window.bootRnpTab === 'function') window.bootRnpTab(true);
                else if (_db && _cab) openMain(true).catch(() => {});
            }
        }
        setTimeout(_retryRnpBoot, 1500);
    }
    setTimeout(_retryRnpBoot, 800);

    let _sheetLayoutKey = `${_isPhone()}|${_isNarrow()}`;
    window.addEventListener('resize', () => {
        const now = `${_isPhone()}|${_isNarrow()}`;
        if (now === _sheetLayoutKey) return;
        _sheetLayoutKey = now;
        if (_db && _cab) _renderActiveTable().catch(() => {});
    });

    // Артикулы Ozon считаются из базы автоматически: правки там сохранить некуда, поэтому говорим об этом сразу, а не молча теряем ввод.
    const _ozGuard = (fn) => function (...a) {
        if (_mp() !== 'wb' && Number(a[0]) >= 8e9) {
            if (window.NrUi) window.NrUi.toast('info', 'Артикул Ozon', 'Себестоимость берётся из WB-артикулов, остальное считается автоматически. Править здесь пока нельзя.', { key: 'oz-ro' });
            _renderActiveTable && _renderActiveTable();
            return undefined;
        }
        return fn.apply(this, a);
    };
    const _tA = _ozGuard(toggleArt), _tC = _ozGuard(setCost), _tL = _ozGuard(setLogisticsUnit), _tO = _ozGuard(setOtherCosts), _tG = _ozGuard(setCategory), _tM = _ozGuard(saveMeta), _tS = _ozGuard(saveManual), _tP = _ozGuard(openPrice);
    return { ready: () => { try { return _rnpMainRendered() && !_rnpIsLoading() && window._rnpLoadedForCabinet === _cab; } catch (e) { return true; } }, init, initCore, ensureReady, setDateRange, renderSummary, setTaxPct, setTaxOn, setTaxDate, openSettings, closeSettings, openPlanFact, openPlanning, getWeekFacts, refreshPlans, closePlanFact, openPhoto, closePhoto, openMain, pick, tog, togGroup, pickGroup, allBtn, pickHit, syncArts, refreshArticles, resyncArticles, syncFinance, toggleArt: _tA, enableAll, setCost: _tC, setLogisticsUnit: _tL, setOtherCosts: _tO, setCategory: _tG, toggleCategory, toggleGroupVisible, openPrice: _tP, openGroupPrice: _ozGuard(openGroupPrice), priceAmount, priceStep, priceAll, priceSend, saveRnpOptions, saveManual: _tS, savePlan, goPlanAhead, saveOzPayout, saveNote, savePhotoComment, saveMeta: _tM, savePeriod, savePromo, refresh, refreshAll, toggleSection, openDeductions, ghOpen, ghInfo, toggleSplit, heatSet, heatRule, heatReset, imgFallback,
             setView, setCompare, toggleCompare, copyPlanFromPrevWeek, exportExcel, setStrategyTab, toggleNotes, notesVisible, setPlanPeriod, setRefMonth, setCompareMonth, toggleCompareMonthMenu, togglePrevWeeks, toggleGalleryPanel, toggleEditMode, togglePhoneBlock, setStockSchemeView,
             syncFinanceRange: _syncFinanceRange, syncAds: _syncAdStats, editResponsibles, wbPhotoUrl: _wbPhotoUrl, copyNmId, copySellerArticle, phoneAllDays, togglePhoneHead, copyArtIds, renameGroup, resetGroupName, moveGroup, moveArt, toggleSettingsGroupOpen, groupsView, setGroupOrder, openExpense, openFinRep };
})();

// Билд минифицирует этот файл в IIFE (esbuild format: 'iife'), из-за чего
// top-level `const RNP` остаётся внутри обёртки и снаружи не виден: дашборд
// вечно ждёт `typeof RNP !== 'undefined'`, а inline-onclick'и падают с
// ReferenceError. Явный экспорт в window переживает минификацию.
window.RNP = RNP;
