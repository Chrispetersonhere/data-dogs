/**
 * Pure validation/parsing for the `filings:write-summary` CLI input.
 * Lives in its own module so the unit tests can exercise it without
 * spawning a process or touching a DB.
 */

export const SEVERITIES = ['none', 'low', 'medium', 'high'] as const;
export type Severity = (typeof SEVERITIES)[number];

export type ChangeRecord = {
  type: 'added' | 'removed' | 'modified' | 'manual_review_required';
  topic?: string;
  before?: string;
  after?: string;
  why_it_matters?: string;
  note?: string;
};

export type WriteSummaryPayload = {
  diffId: number;
  summary: string;
  severity: Severity;
  changes: ChangeRecord[];
  writtenByModel: string;
};

export type WriteSummaryArgs = {
  diffId?: string | number;
  summary?: string;
  severity?: string;
  changesJson?: string;
  changes?: unknown;
  writtenByModel?: string;
};

export class WriteSummaryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WriteSummaryValidationError';
  }
}

function isSeverity(value: unknown): value is Severity {
  return typeof value === 'string' && (SEVERITIES as readonly string[]).includes(value);
}

function coerceDiffId(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  throw new WriteSummaryValidationError('diff-id must be a positive integer');
}

function coerceChanges(value: unknown): ChangeRecord[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new WriteSummaryValidationError('changes must be an array');
  }
  const out: ChangeRecord[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') {
      throw new WriteSummaryValidationError('each change entry must be an object');
    }
    const e = entry as Record<string, unknown>;
    const type = e.type;
    if (
      type !== 'added' &&
      type !== 'removed' &&
      type !== 'modified' &&
      type !== 'manual_review_required'
    ) {
      throw new WriteSummaryValidationError(
        `change.type must be one of added|removed|modified|manual_review_required (got ${String(type)})`,
      );
    }
    const rec: ChangeRecord = { type };
    for (const k of ['topic', 'before', 'after', 'why_it_matters', 'note'] as const) {
      const v = e[k];
      if (v === undefined) continue;
      if (typeof v !== 'string') {
        throw new WriteSummaryValidationError(`change.${k} must be a string when present`);
      }
      rec[k] = v;
    }
    out.push(rec);
  }
  return out;
}

export function validatePayload(args: WriteSummaryArgs): WriteSummaryPayload {
  const diffId = coerceDiffId(args.diffId);

  const summary = typeof args.summary === 'string' ? args.summary.trim() : '';
  if (summary.length === 0) {
    throw new WriteSummaryValidationError('summary is required and must be non-empty');
  }

  if (!isSeverity(args.severity)) {
    throw new WriteSummaryValidationError(
      `severity must be one of: ${SEVERITIES.join(', ')}`,
    );
  }

  let changes: ChangeRecord[];
  if (args.changes !== undefined) {
    changes = coerceChanges(args.changes);
  } else if (typeof args.changesJson === 'string' && args.changesJson.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(args.changesJson);
    } catch {
      throw new WriteSummaryValidationError('changes-json could not be parsed as JSON');
    }
    changes = coerceChanges(parsed);
  } else {
    changes = [];
  }

  const writtenByModel =
    typeof args.writtenByModel === 'string' && args.writtenByModel.trim().length > 0
      ? args.writtenByModel.trim()
      : 'manual';

  return { diffId, summary, severity: args.severity, changes, writtenByModel };
}

/**
 * Parse `--key=value` style flags from argv. JSON payload may also be
 * piped in via stdin; this helper only deals with flags.
 */
export function parseFlags(argv: readonly string[]): WriteSummaryArgs {
  const out: WriteSummaryArgs = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq === -1) continue;
    const key = arg.slice(2, eq);
    const value = arg.slice(eq + 1);
    switch (key) {
      case 'diff-id':
        out.diffId = value;
        break;
      case 'summary':
        out.summary = value;
        break;
      case 'severity':
        out.severity = value;
        break;
      case 'changes-json':
        out.changesJson = value;
        break;
      case 'written-by-model':
      case 'model':
        out.writtenByModel = value;
        break;
      default:
        // Ignore unknown flags so future flags don't break older invocations.
        break;
    }
  }
  return out;
}

export function mergeStdinJson(
  flagArgs: WriteSummaryArgs,
  stdinJson: unknown,
): WriteSummaryArgs {
  if (!stdinJson || typeof stdinJson !== 'object') return flagArgs;
  const obj = stdinJson as Record<string, unknown>;
  return {
    diffId: flagArgs.diffId ?? (obj.diff_id as string | number | undefined) ?? flagArgs.diffId,
    summary: flagArgs.summary ?? (typeof obj.summary === 'string' ? obj.summary : undefined),
    severity:
      flagArgs.severity ?? (typeof obj.severity === 'string' ? obj.severity : undefined),
    changes: flagArgs.changes ?? obj.changes,
    changesJson: flagArgs.changesJson,
    writtenByModel:
      flagArgs.writtenByModel ??
      (typeof obj.written_by_model === 'string' ? obj.written_by_model : undefined),
  };
}
