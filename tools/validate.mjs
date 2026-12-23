// 問題データの点検。問題を追加・修正したら公開前に実行する:  node tools/validate.mjs
// ×=直すまで公開しない  △=意図どおりか確認する
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errs = [], warns = [];
const err = (w, m) => errs.push(`× ${w}: ${m}`), warn = (w, m) => warns.push(`△ ${w}: ${m}`);
function read(f) {
  const p = path.join(ROOT, 'data', f);
  if (!fs.existsSync(p)) { err(f, 'ファイルがありません'); return null; }
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { err(f, `JSONの書き方が正しくありません（カンマや " の付け忘れなど）: ${e.message}`); return null; }
}
const FIELDS = ['id', 'genre', 'level', 'q', 'correct', 'wrong', 'only', 'exp', 'tip', 'image', 'src', 'asOf'];
const BLANK = '【　　】';
const index = read('companies.json'), images = read('images.json');
const ids = new Map(), texts = new Map(), usedImg = new Set(); let total = 0;
if (index && images) {
  const genres = new Set(index.genres.map(g => g.id));
  for (const d of index.decks) {
    for (const k of ['id', 'name', 'short', 'file', 'color']) if (!d[k]) err('companies.json', `${d.id || '?'} に ${k} がありません`);
    const data = read(d.file); if (!data) continue;
    const src = data.sources || {}, usedSrc = new Set(), n = { 一問一答: 0, 一問多答: 0, 穴埋め: 0 }; let longest = 0, singles = 0;
    for (const [k, s] of Object.entries(src)) if (!s.title || !/^https:\/\//.test(s.url || '')) err(d.file, `出典 ${k} の title か url が正しくありません`);
    for (const [i, q] of (data.questions || []).entries()) {
      const at = `${d.file} ${q.id || `${i + 1}問目`}`; total++;
      for (const k of Object.keys(q)) if (!FIELDS.includes(k)) err(at, `知らない項目 "${k}" があります（つづりを確認）`);
      if (!/^[a-z0-9-]+$/.test(q.id || '')) err(at, 'id は半角の英小文字・数字・ハイフンで付けてください');
      if (ids.has(q.id)) err(at, `id が ${ids.get(q.id)} と重複しています`); ids.set(q.id, d.file);
      if (!genres.has(q.genre)) err(at, `ジャンル "${q.genre}" は companies.json にありません`);
      if (![1, 2, 3].includes(q.level)) err(at, 'level は 1・2・3 のどれかにしてください');
      if (!q.q || !q.exp) err(at, '問題文(q)か解説(exp)が空です');
      if (!Array.isArray(q.correct) || !Array.isArray(q.wrong)) { err(at, 'correct と wrong は [ ] で書いてください'); continue; }
      const all = [...q.correct, ...q.wrong];
      if (all.length !== 4) err(at, `選択肢が${all.length}個です（正解と不正解を合わせて4個）`);
      if (!q.correct.length || !q.wrong.length) err(at, '正解と不正解は、それぞれ1個以上必要です');
      if (all.some(c => typeof c !== 'string' || !c.trim())) err(at, '空の選択肢があります');
      if (new Set(all).size !== all.length) err(at, '同じ選択肢があります');
      const blank = (q.q || '').includes(BLANK);
      if (!blank && /【\s*】/.test(q.q || '')) err(at, `空らんは ${BLANK}（全角スペース2つ）で書いてください`);
      if (blank && q.correct.length !== 1) err(at, '穴埋めの正解は1個にしてください');
      if (!blank && q.correct.length > 1) {
        if (!q.q.includes('すべて')) warn(at, '一問多答ですが、問題文に「すべて」がありません');
        if (/[2-4２-４二三四]\s*(つ|個|本|大)|両輪/.test(q.q)) warn(at, '一問多答の問題文から、正解の数が分かってしまいそうです');
      }
      if ('only' in q && (q.only !== true || q.correct.length < 2)) err(at, 'only は一問多答でだけ使い、true と書いてください');
      n[blank ? '穴埋め' : q.correct.length > 1 ? '一問多答' : '一問一答']++;
      if (texts.has(q.q)) warn(at, `${texts.get(q.q)} と問題文が同じです`); texts.set(q.q, q.id);
      if (q.correct.length === 1) { singles++; if (q.wrong.every(w => w.length < q.correct[0].length)) longest++; if (q.wrong.every(w => w.length * 1.7 + 3 < q.correct[0].length)) warn(at, '正解だけが目立って長く、答えが推測できそうです'); }
      if (q.correct.some(c => c.length > 2 && q.q.includes(c))) warn(at, '問題文に正解が含まれています');
      for (const s of q.src || []) { usedSrc.add(s); if (!src[s]) err(at, `出典 "${s}" が sources にありません`); }
      if (!q.src?.length && q.genre !== 'industry') warn(at, '出典がありません');
      if (q.genre === 'ir' && /\d/.test(q.q + q.correct) && !q.asOf && !/目標/.test(q.q)) warn(at, 'IRの数字なのに asOf（いつの情報か）がありません');
      if (q.image) { usedImg.add(q.image); if (!images[q.image]) err(at, `写真 "${q.image}" が images.json にありません`); }
    }
    for (const k of Object.keys(src)) if (!usedSrc.has(k)) warn(d.file, `出典 ${k} は使われていません`);
    const rate = Math.round(longest / singles * 100); if (rate > 40) warn(d.file, `正解がいちばん長い問題が${rate}%あります（25%前後が理想）`);
    console.log(`${d.name}: ${data.questions.length}問（${Object.entries(n).map(([k, v]) => `${k}${v}`).join(' / ')}）正解が最長 ${rate}%`);
  }
  for (const [k, m] of Object.entries(images)) {
    if (!m.file || !fs.existsSync(path.join(ROOT, 'img', m.file))) err('images.json', `${k} の写真ファイルがありません`);
    for (const f of ['title', 'author', 'license', 'page']) if (!m[f]) err('images.json', `${k} の ${f} がありません`);
    if (!usedImg.has(k)) warn('images.json', `${k} はどの問題でも使われていません`);
  }
}
console.log(`合計 ${total}問・写真 ${usedImg.size}枚\n`);
console.log([...errs, ...warns].join('\n') || '問題は見つかりませんでした。');
if (errs.length) { console.log(`\n× が${errs.length}件あります。直してから公開してください。`); process.exit(1); }
