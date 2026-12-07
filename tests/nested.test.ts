import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintDocument } from '../src/schema.ts';

test('accepts nested array item objects', () => {
  const input = {
    name: 'send_batch',
    parameters: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { id: { type: 'string' } },
            required: ['id'],
          },
        },
      },
      required: ['items'],
    },
  };
  assert.equal(lintDocument('tools/send_batch.json', input).length, 0);
});
