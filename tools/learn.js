/* Issueで送られた「覚えたこと」を確認して data/learned.json に書き足す（GitHub Actionsから実行） */
const fs = require('fs'), path = require('path'), Brain = require('../brain.js');
const root = path.join(__dirname, '..'), at = f => path.join(root, 'data', f);
const body = String(JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).issue.body || '');
const buf = fs.readFileSync(at('vectors.bin'));
Brain.init(fs.readFileSync(at('words.txt'), 'utf8'), buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const data = JSON.parse(fs.readFileSync(at('learned.json'), 'utf8'));
data.words.forEach(e => Brain.learnWord(e)); data.pairs.forEach(e => Brain.learnPair(e, true));
let inp; try { inp = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)); } catch { inp = {}; }
const list = x => (Array.isArray(x) ? x : []).slice(0, 300).filter(e => e && typeof e === 'object');
let ok = 0, ng = 0;
for (const { w, why } of list(inp.words)) if (Brain.learnWord({ w, why })) { data.words.push({ w, why }); ok++; } else ng++;
for (const { a, b, why } of list(inp.pairs)) { const s = Brain.learnPair({ a, b, why }); if (s) { data.pairs.push({ a, b, why, s }); ok++; } else ng++; }
const row = e => '  ' + JSON.stringify(e), arr = x => x.length ? '[\n' + x.map(row).join(',\n') + '\n ]' : '[]';
fs.writeFileSync(at('learned.json'), `{\n "words": ${arr(data.words)},\n "pairs": ${arr(data.pairs)}\n}\n`);
fs.writeFileSync(process.env.RESULT_FILE || '/dev/stdout', `${ok}件を本体に組み込みました。` + (ng ? `${ng}件は、もう入っているか、説明を理解できなかったため見送りました。` : '') + '\n');
