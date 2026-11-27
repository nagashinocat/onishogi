// ステージのクリアの印。localStorage は使えない場所（作品の中の iframe など）もあるので、すべて try/catch で「あれば使う」。
const KEY = 'oni-gassen.clears';

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

// テストや保存先がないとき用の、メモリだけの保存先
export function createMemoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } };
}

// 保存先が使えないときも、この起動のあいだは印を覚えておく
const session = new Set();

function readStored(storage) {
  try {
    const raw = storage?.getItem(KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function loadClears(storage = defaultStorage()) {
  const list = readStored(storage);
  if (storage === defaultStorage()) for (const id of session) if (!list.includes(id)) list.push(id);
  return list;
}

export function isCleared(id, storage = defaultStorage()) {
  return loadClears(storage).includes(id);
}

export function markCleared(id, storage = defaultStorage()) {
  if (storage === defaultStorage()) session.add(id);
  const list = readStored(storage);
  if (list.includes(id)) return;
  list.push(id);
  try {
    storage?.setItem(KEY, JSON.stringify(list));
  } catch {
    // 保存できなくても遊べる
  }
}
