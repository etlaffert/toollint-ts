export type Severity = 'error' | 'warning';

export interface Issue {
  file: string;
  path: string;
  severity: Severity;
  code: string;
  message: string;
}

export interface LintOptions {
  warnAsError?: boolean;
}

export interface Summary {
  errors: number;
  warnings: number;
}

export interface ToolSchema {
  name: string;
  schema: unknown;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pathLabel(parts: string[]): string {
  return parts.length === 0 ? '(root)' : parts.join('.');
}

function addIssue(
  issues: Issue[],
  file: string,
  path: string,
  severity: Severity,
  code: string,
  message: string,
): void {
  issues.push({ file, path, severity, code, message });
}

export function extractTools(input: unknown): ToolSchema[] {
  if (Array.isArray(input)) {
    return input.flatMap((item) => extractTools(item));
  }
  if (!isRecord(input)) {
    return [];
  }
  if (Array.isArray(input.tools)) {
    return input.tools.flatMap((item) => extractTools(item));
  }
  if (isRecord(input.function)) {
    const fn = input.function;
    return [{
      name: typeof fn.name === 'string' ? fn.name : '(tool)',
      schema: fn.parameters ?? fn.input_schema ?? {},
    }];
  }
  if (input.parameters !== undefined) {
    return [{
      name: typeof input.name === 'string' ? input.name : '(tool)',
      schema: input.parameters,
    }];
  }
  if (input.properties !== undefined || input.type !== undefined) {
    return [{
      name: typeof input.name === 'string' ? input.name : '(tool)',
      schema: input,
    }];
  }
  return [];
}

function validateSchema(
  file: string,
  schema: unknown,
  pathParts: string[],
  issues: Issue[],
): void {
  if (!isRecord(schema)) {
    addIssue(issues, file, pathLabel(pathParts), 'error', 'schema.invalid', 'schema must be an object');
    return;
  }

  const typeValue = schema.type;
  if (typeValue !== undefined) {
    const typeOk =
      typeof typeValue === 'string' ||
      (Array.isArray(typeValue) &&
        typeValue.length > 0 &&
        typeValue.every((item) => typeof item === 'string'));
    if (!typeOk) {
      addIssue(issues, file, pathLabel([...pathParts, 'type']), 'error', 'type.invalid', 'type must be a string or a non-empty string array');
    }
  }

  if (schema.properties !== undefined) {
    if (!isRecord(schema.properties)) {
      addIssue(issues, file, pathLabel([...pathParts, 'properties']), 'error', 'properties.invalid', 'properties must be an object');
      return;
    }

    const properties = schema.properties;
    const required = schema.required;
    const requiredNames = new Set<string>();

    if (required === undefined) {
      if (Object.keys(properties).length > 0) {
        addIssue(issues, file, pathLabel([...pathParts, 'required']), 'warning', 'required.missing', 'object has properties but no required list');
      }
    } else if (!Array.isArray(required)) {
      addIssue(issues, file, pathLabel([...pathParts, 'required']), 'error', 'required.invalid', 'required must be an array of property names');
    } else {
      for (const entry of required) {
        if (typeof entry !== 'string') {
          addIssue(issues, file, pathLabel([...pathParts, 'required']), 'error', 'required.entry', 'required entries must be strings');
          continue;
        }
        requiredNames.add(entry);
        if (!(entry in properties)) {
          addIssue(issues, file, pathLabel([...pathParts, 'required']), 'error', 'required.unknown', `required entry '${entry}' is not defined in properties`);
        }
      }
      for (const name of Object.keys(properties)) {
        if (!requiredNames.has(name)) {
          addIssue(issues, file, pathLabel([...pathParts, name]), 'warning', 'required.optional', `property '${name}' is not listed in required`);
        }
      }
    }

    for (const [name, child] of Object.entries(properties)) {
      const childPath = [...pathParts, name];
      if (!isRecord(child)) {
        addIssue(issues, file, pathLabel(childPath), 'error', 'property.invalid', `property '${name}' must be an object schema`);
        continue;
      }
      if (child.type === undefined) {
        addIssue(issues, file, pathLabel(childPath), 'error', 'property.missing_type', `property '${name}' is missing type`);
      }
      if (child.type === 'object' || child.properties !== undefined) {
        if (child.properties === undefined) {
          addIssue(issues, file, pathLabel(childPath), 'error', 'properties.missing', `property '${name}' is an object without properties`);
        } else {
          validateSchema(file, child, childPath, issues);
        }
      } else if (child.type === 'array') {
        if (child.items === undefined) {
          addIssue(issues, file, pathLabel(childPath), 'error', 'items.missing', `property '${name}' is an array without items`);
        } else {
          validateSchema(file, child.items, [...childPath, 'items'], issues);
        }
      }
    }
  } else if (schema.type === 'object') {
    addIssue(issues, file, pathLabel([...pathParts, 'properties']), 'error', 'properties.missing', 'object schema is missing properties');
  }

  if (schema.type === 'array') {
    if (schema.items === undefined) {
      addIssue(issues, file, pathLabel([...pathParts, 'items']), 'error', 'items.missing', 'array schema is missing items');
    } else {
      validateSchema(file, schema.items, [...pathParts, 'items'], issues);
    }
  }
}

export function lintDocument(file: string, input: unknown): Issue[] {
  const issues: Issue[] = [];
  const tools = extractTools(input);
  if (tools.length === 0) {
    addIssue(issues, file, '(root)', 'error', 'schema.empty', 'no tool schemas found');
    return issues;
  }
  for (const tool of tools) {
    if (!isRecord(tool.schema)) {
      addIssue(issues, file, tool.name, 'error', 'schema.invalid', `tool '${tool.name}' parameters must be an object`);
      continue;
    }
    validateSchema(file, tool.schema, [tool.name], issues);
  }
  return issues;
}

export function lintText(file: string, text: string): Issue[] {
  try {
    return lintDocument(file, JSON.parse(text) as unknown);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [{
      file,
      path: '(root)',
      severity: 'error',
      code: 'parse.error',
      message,
    }];
  }
}

export function summarize(issues: Issue[], options: LintOptions = {}): Summary {
  let errors = 0;
  let warnings = 0;
  for (const issue of issues) {
    if (issue.severity === 'error' || options.warnAsError) {
      errors += 1;
    } else {
      warnings += 1;
    }
  }
  return { errors, warnings };
}

export function formatIssue(issue: Issue): string {
  return `${issue.file}:${issue.path}: ${issue.severity} ${issue.code}: ${issue.message}`;
}
