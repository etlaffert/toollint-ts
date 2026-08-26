# toollint-ts

`toollint` checks tool-calling JSON schemas before an agent runtime sees them. It is aimed at small webhook and automation tools where a missing `required` entry turns into a vague model failure later.

## What it checks

- The input can be a single schema, an array, or an OpenAI-style `tools` wrapper.
- Every `parameters` object with properties should have a `required` array.
- Every name in `required` must exist under `properties`.
- Every property schema must declare `type`.
- Object properties are checked recursively; array properties must declare `items`.
- Properties that are not listed in `required` are reported as warnings.

## Usage

```sh
node --experimental-strip-types src/cli.ts tools/create_webhook.json tools/update_webhook.json
```

A failing run prints one line per issue:

```text
tools/create_webhook.json:create_webhook.required: error required.unknown: required entry 'url' is not defined in properties
tools/create_webhook.json:create_webhook.events: warning required.optional: property 'events' is not listed in required
1 error(s), 1 warning(s)
```

Use `--warn-as-error` in CI, or `--json` when another script needs the issue list.

## Edge cases

- Missing or unreadable files are reported as `file.read` errors.
- Invalid JSON becomes a `parse.error` instead of a stack trace.
- A directory argument reads its `.json` files in sorted order.
- The CLI exits `1` when errors are present, `2` for usage problems, and `0` when clean.

## Tests

```sh
npm test
```

The suite uses `node:test` and covers required-name checks, nested objects, array items, wrappers, and parse failures.
