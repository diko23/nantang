import { expect, test } from 'vitest';
import { webAssetType } from './web-assets.ts';

test('serves bundled chess client assets with the right content types', () => {
  expect(webAssetType('index-86_Z5.css')).toBe('text/css');
  for (const base of ['index', 'clay', 'three']) expect(webAssetType(base + '-Ab1.js')).toBe('text/javascript');
  for (const base of ['vs', 'room', 'trophy']) expect(webAssetType(base + '-Ab1.webp')).toBe('image/webp');
  for (const base of ['fredoka', 'ibm-plex-mono', 'plus-jakarta-sans-latin-wght-normal']) {
    expect(webAssetType(base + '-Ab1.woff2')).toBe('font/woff2');
  }
});
test('does not serve unrelated files, maps or paths', () => {
  for (const name of ['.env', 'clay-A.js.map', '../index-a.js', 'room-A.js', 'private-B.webp', 'room.webp']) {
    expect(webAssetType(name)).toBeUndefined();
  }
});
