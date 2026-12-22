/* После сборки на Vercel убирает из выкладки то, что сайту не нужно: правила, заметки, код базы и серверных функций, тесты.
   Раньше эти файлы открывались по прямой ссылке (nurcon.kg/CLAUDE.md). Работает только на Vercel: в рабочей папке ничего не удаляет. */
const fs = require('fs'), path = require('path');
const DIRS = ['docs', 'e2e', 'supabase', 'backend', 'test-fixtures', 'scripts', '.claude', '.vscode', '.github'];
const FILES = ['CLAUDE.md', 'deno.lock', 'unlighthouse.config.ts', '.lighthouserc.cjs'];

function prune(root) {
    const gone = [...DIRS, ...FILES, ...fs.readdirSync(root).filter((f) => /_test\.m?js$/.test(f))].filter((f) => fs.existsSync(path.join(root, f)));
    gone.forEach((f) => fs.rmSync(path.join(root, f), { recursive: true, force: true }));
    return gone;
}
module.exports = { prune };
if (require.main === module) {
    if (!process.env.VERCEL) console.log('[prune-deploy] не Vercel, ничего не удаляю');
    else console.log('[prune-deploy] убрано из выкладки: ' + prune(path.join(__dirname, '..')).length);
}
