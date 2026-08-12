import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractTools, lintDocument, lintText, summarize } from '../src/schema.ts';

test('accepts a complete webhook schema', () => {
  const input = {
    name: 'create_webhook',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        events: { type: 'array', items: { type: 'string' } },
      },
      required: ['url', 'events'],
    },
  };
  assert.equal(lintDocument('tools/create_webhook.json', input).length, 0);
});

test('reports required names that do not exist', () => {
  const input = {
    name: 'update_webhook',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url', 'secret'],
    },
  };
  const issues = lintDocument('tools/update_webhook.json', input);
  assert.ok(issues.some((issue) => issue.code === 'required.unknown'));
});

test('warns when an object has no required list', () => {
  const input = {
    name: 'delete_webhook',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' } },
    },
  };
  const issues = lintDocument('tools/delete_webhook.json', input);
  assert.ok(issues.some((issue) => issue.code === 'required.missing'));
});

test('checks nested object and array schemas', () => {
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

test('unwraps openai style tools', () => {
  const input = {
    tools: [{
      type: 'function',
      function: {
        name: 'ping',
        parameters: {
          type: 'object',
          properties: { target: { type: 'string' } },
          required: ['target'],
        },
      },
    }],
  };
  assert.equal(extractTools(input).length, 1);
  assert.equal(lintDocument('tools/ping.json', input).length, 0);
});

test('turns invalid json into an issue', () => {
  const issues = lintText('tools/bad.json', '{');
  assert.equal(issues[0]?.code, 'parse.error');
});

test('warn as error changes the summary', () => {
  const issues = [{
    file: 'tools/a.json',
    path: 'a.required',
    severity: 'warning' as const,
    code: 'required.missing',
    message: 'missing',
  }];
  assert.deepEqual(summarize(issues, { warnAsError: true }), { errors: 1, warnings: 0 });
});
