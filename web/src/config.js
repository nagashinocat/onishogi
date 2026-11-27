// 置き場所の設定。
// SHARE_BASE_URL … 作戦リンクの前半（'#c-<作戦コード>' の前）。公開した場所の URL を入れる。
//   空なら、いま開いているページ（'#' より前）を使う。
export const SHARE_BASE_URL = 'https://claude.ai/artifact/K8omndmDUVuXU1XoV6Dvv2';

export function shareBaseUrl() {
  if (SHARE_BASE_URL) return SHARE_BASE_URL.split('#')[0];
  try {
    return String(globalThis.location?.href ?? '').split('#')[0];
  } catch {
    return '';
  }
}
