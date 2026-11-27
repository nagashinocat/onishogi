// 鬼のモデルは1回の起動で1度だけ読みこみ、骨入りの準備もすませて使い回す。
import { loadOniModels, prepareOniTemplates } from './units.js';

let pending = null;

export function getOniModels() {
  if (!pending) {
    pending = loadOniModels().then((models) => {
      prepareOniTemplates(models);
      return models;
    });
    pending.catch(() => { pending = null; }); // 失敗したら次の戦闘でもう一度読む
  }
  return pending;
}
