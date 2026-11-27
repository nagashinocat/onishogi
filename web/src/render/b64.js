// base64 の文字列を ArrayBuffer にする（.glb を置けないホスト向け：models/<key>.glb.txt に base64 で置く）
export function base64ToArrayBuffer(text) {
  const bin = atob(String(text).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
