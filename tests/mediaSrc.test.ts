import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasInlineMedia, mediaSrc } from '../src/utils/mediaSrc';

describe('mediaSrc', () => {
  it('prefers the Storage URL for new media', () => {
    assert.equal(mediaSrc({ url: 'https://example.test/a.jpg', data: 'data:image/jpeg;base64,AAA' }), 'https://example.test/a.jpg');
  });
  it('falls back to inline data for older records', () => {
    assert.equal(mediaSrc({ data: 'data:image/jpeg;base64,AAA' }), 'data:image/jpeg;base64,AAA');
  });
  it('returns an empty string when neither is set', () => {
    assert.equal(mediaSrc({}), '');
  });
});

describe('hasInlineMedia', () => {
  it('spots records that still carry base64 media', () => {
    assert.equal(hasInlineMedia([{ type: 'image', data: 'data:x' }]), true);
    assert.equal(hasInlineMedia([{ type: 'image', url: 'https://example.test/a.jpg' }]), false);
    assert.equal(hasInlineMedia(undefined), false);
  });
});
