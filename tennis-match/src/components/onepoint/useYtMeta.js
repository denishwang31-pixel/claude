/* ============================================================
   원포인트 — 유튜브 원본 정보(제목·채널명·크기)를 화면에서 바로 받는다

   제목·채널명은 서버에 적지 않는다(저작권 표기 — src/lib/onepoint.js).
   oEmbed 는 API 키가 필요 없고, 원저작자가 제목을 바꾸면 그대로 따라간다.

   받은 값은 **앱이 켜져 있는 동안 메모리에만** 둔다(서버·기기 저장 없음).
   같은 영상을 여러 화면에서 그려도 한 번만 묻는다.
   ============================================================ */
import { useEffect, useState } from 'react';
import { oembedUrl, videoIdOf } from '../../lib/onepoint';

const cache = new Map();     // videoId → { title, channel, width, height } | null(못 받음)
const pending = new Map();   // videoId → Promise
const subs = new Set();

function fetchMeta(v) {
  const id = videoIdOf(v);
  if (!id || cache.has(id) || pending.has(id)) return;
  /* shorts 주소도 watch 주소로 물으면 같은 답이 온다. 원래 주소를 그대로 쓰면 세로 크기를 알려 준다 */
  const url = v.url || `https://www.youtube.com/watch?v=${id}`;
  const p = fetch(oembedUrl(url))
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      cache.set(id, j ? {
        title: String(j.title || ''),
        channel: String(j.author_name || ''),
        width: Number(j.width) || 0,
        height: Number(j.height) || 0,
      } : null);
    })
    .catch(() => { /* 네트워크 — 다음에 다시 묻는다 */ })
    .finally(() => { pending.delete(id); subs.forEach((f) => f()); });
  pending.set(id, p);
}

export const metaOf = (v) => cache.get(videoIdOf(v)) || null;

/** 영상 목록의 원본 정보를 받아 온다. 새 정보가 올 때마다 다시 그리게 숫자를 돌려준다. */
export function useYtMeta(videos) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick((n) => n + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, []);
  useEffect(() => { (videos || []).forEach(fetchMeta); }, [videos]);
  return tick;
}

export default useYtMeta;
