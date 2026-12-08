// Cached reading is intentionally separate from an authenticated member session.
export const CACHE_MAX_AGE = 48 * 60 * 60 * 1000;
const MAX_POSTS = 60;
const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';

export function cannotReachService(error) {
  if (!error) return false;
  if (error.name === 'AuthRetryableFetchError' || error.name === 'AbortError' || error.name === 'TimeoutError') return true;
  return !error.code && /failed to fetch|network request failed|networkerror|load failed|fetch failed/i.test(error.message ?? '');
}

export function getOfflinePosts(snapshot, owner, now = Date.now()) {
  if (!owner || snapshot?.owner !== owner || !Number.isFinite(snapshot.savedAt)
    || snapshot.savedAt > now || now - snapshot.savedAt >= CACHE_MAX_AGE || !Array.isArray(snapshot.posts)) return [];
  return snapshot.posts;
}

/** @param {{owner: string, posts: any[], previous?: any, seenIds?: string[], now?: number}} options */
export function captureOfflinePosts({ owner, posts, previous, seenIds = [], now = Date.now() }) {
  const seen = new Set([
    ...getOfflinePosts(previous, owner, now).filter(post => post.seen).map(post => post.id),
    ...seenIds,
  ]);
  const cached = [];
  for (const post of posts) {
    if (post?.visibility !== 'public' || typeof post.id !== 'string') continue;
    const liked = Array.isArray(post.likes) && post.likes.some(like => like?.user_id === owner);
    const bookmarked = Array.isArray(post.favorites) && post.favorites.some(fav => fav?.user_id === owner);
    const viewed = seen.has(post.id);
    if (!liked && !bookmarked && !viewed) continue;
    cached.push({
      id: post.id,
      title: text(post.title, 200),
      content: text(post.content, 8000),
      scripture: text(post.scripture, 400),
      author: post.is_anonymous ? 'Anonymous believer' : text(post.profiles?.full_name, 100) || 'Believer',
      liked, bookmarked, seen: viewed,
    });
  }
  cached.sort((a, b) => Number(b.liked || b.bookmarked) - Number(a.liked || a.bookmarked));
  return { owner, savedAt: now, posts: cached.slice(0, MAX_POSTS) };
}
