import assert from 'node:assert/strict';
import test from 'node:test';
import { shareNetworks, shareUrl } from './share.ts';

const url = 'https://example.org/pokr-ayrum/';
const title = 'Покр Айрум & горы';

test('every share link carries the page address, encoded, to the network’s own share page', () => {
  const encoded = encodeURIComponent(url);
  assert.equal(shareUrl('telegram', url, title), `https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(title)}`);
  assert.equal(shareUrl('facebook', url, title), `https://www.facebook.com/sharer/sharer.php?u=${encoded}`);
  assert.equal(shareUrl('x', url, title), `https://x.com/intent/post?url=${encoded}&text=${encodeURIComponent(title)}`);
  assert.equal(shareUrl('whatsapp', url, title), `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`);
  for (const network of shareNetworks) {
    const link = new URL(shareUrl(network, url, title));
    assert.equal(link.protocol, 'https:');
    assert.ok([...link.searchParams.values()].some((value) => value.includes(url)), network);
  }
});
