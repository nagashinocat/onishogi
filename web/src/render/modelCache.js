// 鬼のモデルは1回の起動で1度だけ読みこみ、骨入りの準備もすませて使い回す。
import { loadOniModels, prepareOniTemplates, releaseTemplatesGpu } from './units.js';

let pending = null;
let loaded = null;

export function getOniModels() {
  if (!pending) {
    pending = loadOniModels().then((models) => {
      prepareOniTemplates(models);
      loaded = models;
      return models;
    });
    pending.catch(() => { pending = null; }); // 失敗したら次の戦闘でもう一度読む
  }
  return pending;
}

// 3D の画面を閉じるとき、renderer.dispose() の前に呼ぶ（使い回しのモデルを古い renderer から外す）。
// ほかに生きている renderer があると、そちらからも外れてしまう（いまは3Dの画面が同時に2つ開くことはない）
export function releaseOniModelsGpu() {
  releaseTemplatesGpu(loaded);
}
