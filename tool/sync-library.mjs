import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const site = fileURLToPath(new URL('../kutuphane/', import.meta.url));
const source = fileURLToPath(new URL('../../../assets/library_preview/', import.meta.url));
const target = join(site,'katalog.json');
const maxIndex = 1024 ** 2;
const maxFile = 5 * maxIndex;
const checking = process.argv.includes('--check');
const hash = b => createHash('sha256').update(b).digest('hex');
function read(path, limit) {
  if (statSync(path).size > limit) throw Error('Dosya sınırı aşıldı: ' + path);
  return readFileSync(path);
}

// Uygulamanın çizim dili tarayıcıda çalışmadığında aynı paketten
// şekle ihtiyaç duymayan, çözümlü bir örnek seç.
function alternative(book) {
  for (const { text, solution } of book.questions) {
    if (!solution?.explanation || !/^[A-E]$/.test(solution.correctAnswer ?? '')) continue;
    if (/:::|\\|\$|grafi|şekil|şema|tablo|şekle|görsel|çizim|\*\*/iu.test(text + solution.explanation)) continue;
    const [stem,...choices] = text.split(/\r?\n[A-E]\)\s*/);
    if (choices.length !== 5 || !choices.every(v => v.trim()) || !stem.trim()) continue;
    return { stem, choices, answer: 'ABCDE'.indexOf(solution.correctAnswer), solution: solution.explanation };
  }
}

const current = JSON.parse(read(target,maxIndex));
const hasSource = existsSync(join(source,'katalog.json'));
if (!hasSource && !process.argv.includes('--build')) throw Error('Balpy kaynak kataloğu bulunamadı.');
// Site tek başına indirildiğinde yalnız depodaki kopya doğrulanabilir.
const app = hasSource ? JSON.parse(read(join(source,'katalog.json'),maxIndex)) :
  {schemaVersion:current.schemaVersion,collections:current.collections.filter(e=>e.status==='published')};
if (app.schemaVersion !== 1 || current.schemaVersion !== 1 || !app.collections.length) throw Error('Katalog biçimi geçersiz.');
const ids = new Set();
const pending = [];
let total = 0;
let largest = 0;
const entries = app.collections.map(row => {
  const {id,version,file,sizeBytes,sha256} = row;
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id) || ids.has(id) || row.status !== 'published' ||
      !Number.isSafeInteger(version) || version < 1 || file !== 'dosyalar/'+id+'/v'+version+'.balpy' ||
      !current.exams.some(e=>e.id===row.exam) || !Number.isFinite(Date.parse(row.updated))) throw Error('Kayıt geçersiz: '+id);
  ids.add(id);
  const old = current.collections.find(e=>e.id===id && e.status==='published');
  if (old && (old.version > version || (old.version === version && old.sha256 !== sha256))) {
    throw Error('Mevcut sürüm korunmalı. Yeni sürüm numarası ver: '+id);
  }
  const dest = join(site,file);
  const data = read(hasSource ? join(source,id+'.balpy') : dest,maxFile);
  if (!data.length || data.length !== sizeBytes || hash(data) !== sha256) throw Error('Boyut veya imza farklı: '+id);
  const {collections} = JSON.parse(data);
  const book = collections[0];
  if (collections.length!==1 || book.name!==row.title || book.notes.length!==row.counts.notes ||
      book.questions.length!==row.counts.questions || book.flashcards.length!==row.counts.cards ||
      JSON.stringify(book.studyGroups.map(g=>g.name))!==JSON.stringify(row.topics)) throw Error('İçerik uyuşmuyor: '+id);
  if (row.taskOnly === true &&
      (!['tyt', 'ayt'].includes(row.exam) || row.code != null ||
       Object.hasOwn(row, 'sample') || Object.hasOwn(row, 'supplementalGroups') ||
       !Number.isSafeInteger(row.counts.tasks) || row.counts.tasks < 1 ||
       row.counts.notes !== 0 || row.counts.cards !== 0 || row.counts.questions !== 0 ||
       !Array.isArray(book.tasks) || book.tasks.length !== row.counts.tasks)) throw Error('Görev paketi uyuşmuyor: '+id);
  if (existsSync(dest)) {
    if (hash(read(dest,maxFile)) !== sha256) throw Error('Aynı sürümde farklı dosya: '+file);
  } else pending.push({dest,data});
  total += sizeBytes;
  largest = Math.max(largest,sizeBytes);
  const entry = {...row};
  delete entry.webQuestion;
  if (JSON.stringify(row.sample?.question ?? {}).includes(':::')) entry.webQuestion=alternative(book);
  return entry;
});
const previews = current.collections.filter(e=>e.status==='preview' && !ids.has(e.id));
const next = {...current,collections:[...entries,...previews]};
if (JSON.stringify(next.collections)!==JSON.stringify(current.collections)) {
  next.updated = new Date().toISOString().slice(0,10);
}
const encoded = JSON.stringify(next,null,2)+'\n';
const bytes = Buffer.byteLength(encoded);
if (bytes>maxIndex) throw Error('Katalog 1 MiB sınırını aşıyor.');
const changed = JSON.stringify(next)!==JSON.stringify(current);
if (checking && (changed || pending.length)) throw Error('Web kopyası eski. npm run kitaplik çalıştır.');
// Katalog en son değişir. Eski dosyalar önceki bağlantılar için korunur.
for (const {dest,data} of pending) {
  mkdirSync(dirname(dest),{recursive:true});
  writeFileSync(dest,data,{flag:'wx'});
}
if (changed) {
  const temp=target+'.'+process.pid+'.tmp';
  writeFileSync(temp,encoded,{flag:'wx'});
  renameSync(temp,target);
}
console.log({paket:entries.length,onizleme:previews.length,yeniDosya:pending.length,toplamBayt:total,enBuyukBayt:largest,katalogBayt:statSync(target).size,katalogSiniri:maxIndex,paketSiniri:maxFile});
