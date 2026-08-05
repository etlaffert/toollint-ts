import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { formatIssue, lintText, summarize, type Issue } from './schema.ts';

interface CliOptions {
  files: string[];
  json: boolean;
  warnAsError: boolean;
  help: boolean;
}

const USAGE = `Usage: toollint [options] <tools...>

Options:
  --json           print machine-readable output
  --warn-as-error  fail on warnings
  -h, --help       show this help

Examples:
  toollint tools/*.json
  toollint --warn-as-error tools/create_webhook.json
`;

export function parseArgs(argv: string[]): CliOptions {
  const files: string[] = [];
  let json = false;
  let warnAsError = false;
  let help = false;

  for (const arg of argv) {
    if (arg === '--json') {
      json = true;
    } else if (arg === '--warn-as-error') {
      warnAsError = true;
    } else if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`);
    } else {
      files.push(arg);
    }
  }

  return { files, json, warnAsError, help };
}

function expandInputs(inputs: string[]): string[] {
  const files: string[] = [];
  for (const input of inputs) {
    try {
      const info = statSync(input);
      if (info.isDirectory()) {
        for (const entry of readdirSync(input).sort()) {
          const full = join(input, entry);
          if (statSync(full).isFile() && extname(entry).toLowerCase() === '.json') {
            files.push(full);
          }
        }
      } else {
        files.push(input);
      }
    } catch {
      files.push(input);
    }
  }
  return files;
}

function printHuman(files: string[], issues: Issue[], warnAsError: boolean): void {
  if (issues.length === 0) {
    console.log(`ok ${files.length} file(s)`);
    return;
  }
  for (const issue of issues) {
    console.log(formatIssue(issue));
  }
  const summary = summarize(issues, { warnAsError });
  console.log(`${summary.errors} error(s), ${summary.warnings} warning(s)`);
}

export function main(argv: string[]): number {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  if (options.help) {
    console.log(USAGE.trimEnd());
    return 0;
  }

  const files = expandInputs(options.files);
  if (files.length === 0) {
    console.error('toollint: no input files');
    return 2;
  }

  const issues: Issue[] = [];
  for (const file of files) {
    try {
      const text = readFileSync(file, 'utf8');
      issues.push(...lintText(file, text));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      issues.push({
        file,
        path: '(file)',
        severity: 'error',
        code: 'file.read',
        message,
      });
    }
  }

  if (options.json) {
    console.log(JSON.stringify({ files, issues, summary: summarize(issues, { warnAsError: options.warnAsError }) }, null, 2));
  } else {
    printHuman(files, issues, options.warnAsError);
  }

  return summarize(issues, { warnAsError: options.warnAsError }).errors > 0 ? 1 : 0;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = main(process.argv.slice(2));
}
