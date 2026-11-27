// 画面をまたいで持つデータ。
export const state = {
  stage: null, // 選んだステージ
  army: null, // 作った軍
  shared: null, // 共有リンクの中身
  result: null, // 直前の試合の結果
};

export function resetState() {
  state.stage = null;
  state.army = null;
  state.shared = null;
  state.result = null;
}
