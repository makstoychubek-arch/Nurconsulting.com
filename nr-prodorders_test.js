// Проверка данных «Заказа на производство»: строки и столбцы сходятся с итогами из PDF
const PO = require('./nr-prodorders.js');
const bad = PO.check();
if (bad.length) { console.error('Расхождения:\n' + bad.join('\n')); process.exit(1); }
const total = PO.ORDERS.reduce((a, o) => a + o.total, 0);
if (PO.ORDERS.length !== 8 || total !== 10000 + 2000 + 15000 + 3000 + 9000 + 3000 + 10000 + 7900) { console.error('Не тот состав заказов', PO.ORDERS.length, total); process.exit(1); }
const fs = require('fs');
for (const o of PO.ORDERS) for (let i = 0; i < o.rows.length; i++) if (!fs.existsSync(`img/po/${o.ph}-${i}.jpg`)) { console.error('Нет фото', o.ph, i); process.exit(1); }
for (const g of PO.GROUPS) if (!fs.existsSync('img/po/' + g.pdf)) { console.error('Нет PDF', g.pdf); process.exit(1); }
console.log('ok: заказы на производство сходятся с PDF (8 заказов, ' + total + ' шт)');
