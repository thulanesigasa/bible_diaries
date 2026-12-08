import test from 'node:test';
import assert from 'node:assert/strict';
import { CACHE_MAX_AGE, cannotReachService, captureOfflinePosts, getOfflinePosts } from '../../mobile/src/lib/offline-feed.mjs';

const now = 2 * CACHE_MAX_AGE;
const post = (id, extra) => ({ id, visibility: 'public', content: id, ...extra });
test('only seen or interacted public reflections are saved, with minimal fields', () => {
  const posts = [
    post('liked', { likes: [{ user_id: 'me' }], profiles: { full_name: 'Ada', email: 'private@example.net' }, comments: ['private data'] }),
    post('saved', { favorites: [{ user_id: 'me' }] }),
    post('viewed', { is_anonymous: true, profiles: { full_name: 'Hidden' } }),
    post('unseen', { likes: [{ user_id: 'other' }] }),
    post('private', { visibility: 'private', favorites: [{ user_id: 'me' }] }),
    post('unknown', { visibility: null }),
  ];
  const snapshot = captureOfflinePosts({ owner: 'me', posts, seenIds: ['viewed', 'private', 'unknown'], now });
  assert.deepEqual(snapshot.posts.map(row => row.id), ['liked', 'saved', 'viewed']);
  assert.equal(snapshot.posts[2].author, 'Anonymous believer');
  assert.doesNotMatch(JSON.stringify(snapshot), /private data|example\.net|Hidden/);
});
test('cache is isolated by account, expires, and drops removed or newly private rows', () => {
  const previous = captureOfflinePosts({ owner: 'me', posts: [post('removed'), post('private'), post('keep')], seenIds: ['removed', 'private', 'keep'], now });
  assert.deepEqual(getOfflinePosts(previous, 'other', now), []);
  assert.deepEqual(getOfflinePosts(previous, 'me', now + CACHE_MAX_AGE), []);
  const next = captureOfflinePosts({ owner: 'me', previous, posts: [post('private', { visibility: 'private' }), post('keep')], now: now + 1 });
  assert.deepEqual(next.posts.map(item => item.id), ['keep']);
});
test('explicit sign-in and permission errors are not connectivity failures', () => {
  assert.equal(cannotReachService({ name: 'AuthRetryableFetchError' }), true);
  assert.equal(cannotReachService({ message: 'TypeError: Network request failed', code: '' }), true);
  assert.equal(cannotReachService({ message: 'permission denied', code: '42501' }), false);
  assert.equal(cannotReachService({ name: 'AuthApiError', code: 'session_not_found' }), false);
});
