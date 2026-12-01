import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCarStatus,
  isCarStatus,
  MAX_CAR_IMAGES,
  parseImagePaths,
} from '../src/lib/inventory.ts';

test('legacy active flags resolve to a valid lifecycle status', () => {
  assert.equal(getCarStatus(null, true), 'available');
  assert.equal(getCarStatus(null, false), 'archived');
  assert.equal(getCarStatus('reserved', false), 'reserved');
  assert.equal(getCarStatus('invalid', true), 'available');
  assert.equal(isCarStatus('sold'), true);
  assert.equal(isCarStatus('pending'), false);
});

test('image lists are validated and capped without dropping entries', () => {
  assert.deepEqual(parseImagePaths(['cover.webp', 'interior.webp']), ['cover.webp', 'interior.webp']);
  assert.equal(parseImagePaths(Array(MAX_CAR_IMAGES).fill('image.webp'))?.length, MAX_CAR_IMAGES);
  assert.equal(parseImagePaths(Array(MAX_CAR_IMAGES + 1).fill('image.webp')), null);
  assert.equal(parseImagePaths(['']), null);
  assert.equal(parseImagePaths([null]), null);
});
