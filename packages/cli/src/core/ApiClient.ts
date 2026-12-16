/**
 * API Client for communicating with Translation Management System
 *
 * Endpoints (project determined by API key):
 * - GET /v1/project - Validate API key and get project info
 * - GET /v1/translations - Fetch translations
 * - POST /v1/projects/:projectId/import/commit - Bulk push translations
 * - POST /v1/projects/:projectId/mt/fill - Machine-translate missing values
 * - GET /v1/projects/:projectId/keys/batch/mt/:jobId/status - One MT job
 */

import type {
  ProjectInfo,
  TranslationsResponse,
  ApiTranslationsResponse,
  TranslationData,
  PushResult,
  ForceMode,
} from "../types";
import { wrapError, ErrorCodes, TypegenError } from "../utils/errors";
import { counted } from "../utils/count";
import { API_URL_RULE, isApiUrl, scrubUrls, serverOf } from "./apiBaseUrl";
import {
  DEFAULT_COMMIT_TIMEOUT_MS,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_WRITE_TIMEOUT_MS,
  MAX_TIMER_MS,
  isValidTimeoutMs,
} from "./timeouts";
import {
  isMtFillResponse,
  isMtJobStatus,
  type MtFillRequest,
  type MtFillResponse,
  type MtJobStatus,
} from "./translateApi";
import { dictionaryFrom, emptyDictionary, hasOwnKey } from "../utils/dictionary";

export interface ApiClientOptions {
  apiKey: string;
  apiBaseUrl: string;
  /** Milliseconds for each read request. */
  timeout?: number;
  /**
   * Milliseconds for each write other than the push commit. Defaults to
   * `timeout` when that is given, else 150 s.
   */
  writeTimeout?: number;
  /**
   * Milliseconds for the push commit, which can take minutes on a large
   * catalog. Defaults to `timeout` when that is given, else five minutes.
   */
  commitTimeout?: number;
}

export interface FetchTranslationsOptions {
  locales?: string[];
  namespaces?: string[];
}

export interface NamespaceInfo {
  id: number;
  projectId: number;
  namespace: string;
  description: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PushTranslationsOptions {
  translations: TranslationData;
  forceMode: Exclude<ForceMode, "ask">;
  /**
   * Remote translations already fetched by the command layer for conflict
   * prompts. Used to avoid a second API round-trip for keep/abort modes.
   */
  preloadedRemote?: TranslationsResponse;
  /**
   * Called exactly once, after the bulk commit succeeds, with
   * `completed === total` — the whole push is a single request, so there is no
   * intermediate progress to report. `total` is 0 when the payload carries no
   * translation values. A commit that fails reports nothing.
   */
  onProgress?: (progress: PushProgress) => void;
  /**
   * Sent as the commit's `scheduleAutoMt` option when given: `false` stops
   * the platform's auto-translate after this import. Left out, the commit
   * options are as they always were.
   */
  scheduleAutoMt?: boolean;
}

export interface PushProgress {
  total: number;
  completed: number;
  created: number;
  updated: number;
  skipped: number;
}

interface BulkImportResponse {
  success: boolean;
  stats: {
    keysCreated: number;
    keysUpdated: number;
    keysDeleted: number;
    translationsCreated: number;
    translationsUpdated: number;
    /** Absent on platforms that predate per-value counts. */
    translationsSkipped?: number;
    namespacesCreated: string[];
    skippedLocales?: string[];
  };
  errors?: Array<{ key: string; namespace: string; message: string }>;
}

interface RequestJsonOptions {
  /** Retry 429/5xx/network failures. Defaults to true; the commit POST opts out. */
  retryTransient?: boolean;
  /** Prefix of a non-2xx failure message, e.g. "Failed to fetch schema". */
  failure: string;
  /** Message for a 403; without it a 403 reports like any other failure. */
  forbidden?: string;
  /** Appended to a 403: which command needs which API key scope. */
  scopeHint?: string;
  /** Replaces `scopeHint` when the 403 says the key's locale limits forbid it. */
  restrictedHint?: string;
  /** Appended when the request got no answer: what a sent-but-unanswered write means. */
  unansweredHint?: string;
  /** Overrides the client's read timeout for this request. */
  timeoutMs?: number;
}

/** Error bodies are read up to this many bytes; the rest is discarded. */
const ERROR_BODY_LIMIT_BYTES = 64 * 1024;
/** A platform message longer than this is cut, so one error stays one line. */
const ERROR_MESSAGE_LIMIT_CHARS = 500;

/**
 * The error a non-2xx response that will not be retried turns into. The
 * platform answers failures with `{ code, message, meta? }`; its `message` is
 * the actionable part (which keys conflict, which locale is unknown), so it is
 * read — under the caller's request timer — and appended to the status line.
 * A body that is not that JSON shape falls back to the status line alone.
 */
async function httpError(
  response: Response,
  opts: RequestJsonOptions,
  signal: AbortSignal,
  base: string,
  urls: string[],
): Promise<TypegenError> {
  if (response.status === 401) {
    await discardBody(response);
    return new TypegenError(
      `Invalid API key: ${base} rejected it (401). Check COMVI_API_KEY: the key may be mistyped, ` +
        "revoked or expired, or made on another server. Create a key in the project's settings → API keys.",
      ErrorCodes.API_AUTH_FAILED,
    );
  }

  const body = parseErrorBody(await readBoundedText(response, signal).catch(() => ""));
  // A body may repeat the route it was asked for, token and all: no URL or path is printed.
  if (body.message) body.message = scrubUrls(body.message, ...urls);
  const details: Record<string, unknown> = { status: response.status, ...body };
  // A caller that does not retry itself (the MT job poller) still honours it.
  if (response.status === 429) {
    const wait = retryAfterMs(response);
    if (wait !== undefined) details.retryAfterMs = wait;
  }

  // The platform says why: a missing scope, a plan limit, read-only billing.
  if (response.status === 403 && opts.forbidden) {
    const reason = body.message
      ? `: ${body.message}${body.code ? ` (${body.code})` : ""}`
      : body.code
        ? ` (${body.code})`
        : "";
    const sentence = `${opts.forbidden}${reason}`;
    const stop = /[.!?…]$/u.test(sentence) ? "" : ".";
    // Tied to the platform's wording (assertUnrestrictedProjectLocaleAccess): the 403 has no own code.
    const restricted =
      opts.restrictedHint && body.message?.includes("requires unrestricted project access");
    const advice = restricted ? opts.restrictedHint : opts.scopeHint;
    const hint = advice ? ` ${advice}` : "";
    return new TypegenError(
      `${sentence}${stop}${hint}`,
      ErrorCodes.API_AUTH_FAILED,
      undefined,
      details,
    );
  }

  const statusText = response.statusText ? ` ${response.statusText}` : "";
  const statusLine = `${opts.failure}: ${response.status}${statusText}`;
  const field = fieldOf(body.meta);
  const message = body.message
    ? `${statusLine}${body.code ? ` (${body.code})` : ""}: ${body.message}`
    : body.code
      ? `${statusLine} (${body.code}${field ? `: ${field}` : ""})`
      : statusLine;
  const hint = notFoundHint(response.status, body.code, base);
  return new TypegenError(
    hint ? `${message.replace(/\.$/, "")}${hint}` : message,
    ErrorCodes.API_FETCH_FAILED,
    undefined,
    details,
  );
}

/** What a 404 means for the user: a project the key no longer reaches, or a wrong server. */
function notFoundHint(status: number, code: string | undefined, base: string): string {
  if (status !== 404) return "";
  if (code === "PROJECT_NOT_FOUND")
    return ". The API key's project is gone, or the key belongs to another server: check COMVI_API_KEY and apiBaseUrl.";
  // A route the server lacks answers without a platform error code; a coded 404 is about a resource.
  return code === undefined
    ? `. ${base} has no such route: check that apiBaseUrl (or COMVI_API_BASE_URL) is the Comvi API server, or update the platform.`
    : "";
}

/** A request that never got an answer: say where it went and what to check. */
function unreachable(
  error: unknown,
  failure: string,
  base: string,
  urls: string[],
  unansweredHint?: string,
): TypegenError {
  const prefix = `${failure}: cannot reach ${base}`;
  const wrapped = wrapError(error, prefix, ErrorCodes.API_CONNECTION_FAILED);
  // The network layer's own words may hold the URL it was given.
  const reason = scrubUrls(
    wrapped.message.startsWith(prefix)
      ? wrapped.message.slice(prefix.length)
      : `: ${wrapped.message}`,
    ...urls,
  );
  return new TypegenError(
    `${prefix}${reason}. Check that the server is running and that apiBaseUrl (or COMVI_API_BASE_URL) ` +
      `points to it, and your network or proxy.${unansweredHint ? ` ${unansweredHint}` : ""}`,
    ErrorCodes.API_CONNECTION_FAILED,
    wrapped.cause,
  );
}

/** The `field` a platform validation error names, when it names one. */
function fieldOf(meta: unknown): string | undefined {
  if (typeof meta !== "object" || meta === null) return undefined;
  return oneLine((meta as Record<string, unknown>).field);
}

/**
 * Releases a body the client will not read. The request timer stops when the
 * attempt ends, so a server that keeps streaming would otherwise hold the
 * socket open indefinitely.
 */
async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Already closed or errored: nothing left to release.
  }
}

async function readBoundedText(response: Response, signal?: AbortSignal): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return typeof response.text === "function"
      ? (await response.text()).slice(0, ERROR_BODY_LIMIT_BYTES)
      : "";
  }
  // The request timer still runs: a body that stalls is cut when it fires.
  // Cancelling resolves the pending read; the cancel itself is never awaited,
  // so a transport that never confirms it cannot hold the command.
  const cancel = () => void reader.cancel().catch(() => undefined);
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < ERROR_BODY_LIMIT_BYTES) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const kept = value.subarray(0, ERROR_BODY_LIMIT_BYTES - size);
      chunks.push(kept);
      size += kept.byteLength;
    }
    if (size >= ERROR_BODY_LIMIT_BYTES) {
      cancel();
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes.subarray(0, ERROR_BODY_LIMIT_BYTES));
}

function parseErrorBody(text: string): { code?: string; message?: string; meta?: unknown } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }

  const record = parsed as Record<string, unknown>;
  const result: { code?: string; message?: string; meta?: unknown } = {};
  const message = oneLine(record.message);
  if (message) {
    result.message = message;
  }
  const code = oneLine(record.code);
  if (code) {
    result.code = code;
  }
  if (record.meta !== undefined) {
    result.meta = record.meta;
  }
  return result;
}

/** A string field as one trimmed, bounded line; anything else is dropped. */
function oneLine(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const line = value.replace(/[\p{Cc}\s]+/gu, " ").trim();
  if (!line) {
    return undefined;
  }
  return line.length > ERROR_MESSAGE_LIMIT_CHARS
    ? `${line.slice(0, ERROR_MESSAGE_LIMIT_CHARS)}…`
    : line;
}

const MAX_RETRIES = 2;

const RETRY_BASE_DELAY_MS = 500;
const RETRY_AFTER_CAP_MS = 30_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The wait a `Retry-After` header asks for, capped; undefined without a usable one. */
function retryAfterMs(response: Response): number | undefined {
  const retryAfterValue = response.headers?.get?.("retry-after");
  if (retryAfterValue !== null && retryAfterValue !== undefined) {
    const retryAfterSeconds = Number(retryAfterValue);
    if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
      return Math.min(retryAfterSeconds * 1000, RETRY_AFTER_CAP_MS);
    }

    const retryAt = Date.parse(retryAfterValue);
    if (Number.isFinite(retryAt)) {
      return Math.min(Math.max(retryAt - Date.now(), 0), RETRY_AFTER_CAP_MS);
    }
  }
  return undefined;
}

function retryDelayMs(response: Response, attempt: number): number {
  return retryAfterMs(response) ?? RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
}

export const API_ENDPOINTS = {
  project: "/v1/project",
  projectLocales: "/v1/project/locales",
  translations: "/v1/translations",
  projectNamespaces: (projectId: number) => `/v1/projects/${projectId}/namespaces`,
  projectImportCommit: (projectId: number) => `/v1/projects/${projectId}/import/commit`,
  projectMtFill: (projectId: number) => `/v1/projects/${projectId}/mt/fill`,
  projectMtJobStatus: (projectId: number, jobId: string) =>
    `/v1/projects/${projectId}/keys/batch/mt/${encodeURIComponent(jobId)}/status`,
} as const;

export class ApiClient {
  private apiKey: string;
  private apiBaseUrl: string;
  private timeout: number;
  private writeTimeout: number;
  private commitTimeout: number;
  private projectInfo?: ProjectInfo;
  private projectInfoPromise?: Promise<ProjectInfo>;

  constructor(options: ApiClientOptions) {
    if (!options.apiKey || typeof options.apiKey !== "string" || options.apiKey.trim() === "") {
      throw new TypegenError(
        "API key is required and must be a non-empty string",
        ErrorCodes.VALIDATION_FAILED,
      );
    }

    if (!options.apiBaseUrl || typeof options.apiBaseUrl !== "string") {
      throw new TypegenError(
        "API base URL is required and must be a string",
        ErrorCodes.VALIDATION_FAILED,
      );
    }

    if (!isApiUrl(options.apiBaseUrl)) {
      throw new TypegenError(
        `Invalid API base URL: it must be ${API_URL_RULE}`,
        ErrorCodes.INVALID_INPUT,
      );
    }

    for (const name of ["timeout", "writeTimeout", "commitTimeout"] as const) {
      const value: unknown = options[name];
      if (value !== undefined && !isValidTimeoutMs(value)) {
        throw new TypegenError(
          `Timeout must be a positive number of milliseconds up to ${MAX_TIMER_MS}: ${name} is ${String(value)}`,
          ErrorCodes.INVALID_INPUT,
        );
      }
    }

    this.apiKey = options.apiKey.trim();
    this.apiBaseUrl = options.apiBaseUrl.replace(/\/$/, ""); // Remove trailing slash
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT_MS;
    this.writeTimeout = options.writeTimeout ?? options.timeout ?? DEFAULT_WRITE_TIMEOUT_MS;
    this.commitTimeout = options.commitTimeout ?? options.timeout ?? DEFAULT_COMMIT_TIMEOUT_MS;
  }

  /**
   * Fetch, check the status, and parse the JSON body under ONE timeout: the
   * timer starts before `fetch` and is cleared only after the body is read, so
   * a server that sends headers promptly and then stalls the body still times
   * out. Retries 429, 5xx, and network errors only when `retryTransient` is
   * set. Mutation requests opt out because a failed-after-send commit may
   * already have been applied server-side. A timeout is never retried.
   * Without `timeoutMs`, a GET gets the read timeout and any other method the
   * write timeout.
   */
  private async requestJson<T>(
    url: string,
    init: RequestInit,
    opts: RequestJsonOptions,
  ): Promise<T> {
    const retryTransient = opts.retryTransient ?? true;
    const timeoutMs = opts.timeoutMs ?? this.defaultTimeoutFor(init.method);
    let attempt = 0;

    for (;;) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      let retryAfterMs: number | undefined;

      try {
        let response: Response | undefined;
        try {
          response = await fetch(url, { ...init, signal: controller.signal });
        } catch (error) {
          const isAbort = error instanceof Error && error.name === "AbortError";
          if (!(retryTransient && !isAbort && attempt < MAX_RETRIES)) {
            throw isAbort
              ? error
              : unreachable(
                  error,
                  opts.failure,
                  serverOf(this.apiBaseUrl),
                  [url, this.apiBaseUrl],
                  opts.unansweredHint,
                );
          }
          retryAfterMs = RETRY_BASE_DELAY_MS * 2 ** attempt;
        }

        if (response) {
          if (response.ok) {
            try {
              return (await response.json()) as T;
            } catch (error) {
              if (error instanceof Error && error.name === "AbortError") throw error;
              throw new TypegenError(
                `${opts.failure}: the response is not JSON`,
                ErrorCodes.API_INVALID_RESPONSE,
              );
            }
          }

          const retryable = retryTransient && (response.status === 429 || response.status >= 500);
          if (!(retryable && attempt < MAX_RETRIES)) {
            throw await httpError(response, opts, controller.signal, serverOf(this.apiBaseUrl), [
              url,
              this.apiBaseUrl,
            ]);
          }
          retryAfterMs = retryDelayMs(response, attempt + 1);
          await discardBody(response);
        }
      } finally {
        clearTimeout(timeoutId);
      }

      attempt++;
      await delay(retryAfterMs ?? 0);
    }
  }

  private defaultTimeoutFor(method = "GET"): number {
    return method.toUpperCase() === "GET" ? this.timeout : this.writeTimeout;
  }

  private authHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
  }

  /**
   * Validate API key and get project info
   * GET /v1/project
   */
  async validateApiKey(): Promise<ProjectInfo> {
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.project}`;

    try {
      const projectInfo = await this.requestJson<ProjectInfo>(
        url,
        { method: "GET", headers: this.authHeaders() },
        { failure: "Failed to validate API key" },
      );
      // A positive safe integer: an id of 0 or -1 would build request URLs no project has.
      if (!isRecord(projectInfo) || !isProjectId(projectInfo.id)) {
        throw invalidResponse("project");
      }
      this.projectInfo = projectInfo;
      return projectInfo;
    } catch (error) {
      if (error instanceof TypegenError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Request timeout after ${this.timeout}ms`,
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(error, "Failed to validate API key", ErrorCodes.API_CONNECTION_FAILED);
    }
  }

  /**
   * Fetch translations from TMS
   * GET /v1/translations
   */
  async fetchTranslations(options: FetchTranslationsOptions = {}): Promise<TranslationsResponse> {
    const params = new URLSearchParams();

    if (options.locales?.length) {
      params.set("locales", options.locales.join(","));
    }
    if (options.namespaces?.length) {
      params.set("namespaces", options.namespaces.join(","));
    }

    const queryString = params.toString();
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.translations}${queryString ? `?${queryString}` : ""}`;

    try {
      const body = await this.requestJson<ApiTranslationsResponse>(
        url,
        { method: "GET", headers: this.authHeaders() },
        {
          failure: "Failed to fetch translations",
          forbidden: "Access denied to this project",
          scopeHint: "Reading translations needs an API key with the translations:read scope.",
        },
      );
      if (!isTranslationsResponse(body)) throw invalidResponse("translations");
      return normalizeTranslationsResponse(body);
    } catch (error) {
      if (error instanceof TypegenError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Request timeout after ${this.timeout}ms`,
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(error, "Failed to fetch translations", ErrorCodes.API_CONNECTION_FAILED);
    }
  }

  /**
   * The locale codes this key may read and write, in the project's spelling
   * (the language restrictions of the key's owner applied).
   * GET /v1/project/locales — `undefined` from a platform that lacks it.
   */
  async fetchProjectLocales(): Promise<string[] | undefined> {
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.projectLocales}`;

    let body: unknown;
    try {
      body = await this.requestJson<unknown>(
        url,
        { method: "GET", headers: this.authHeaders() },
        { failure: "Failed to fetch project locales", forbidden: "Access denied to this project" },
      );
    } catch (error) {
      // A platform without the route answers a plain 404; a project that is
      // gone says PROJECT_NOT_FOUND, and that one is the key's problem.
      if (
        error instanceof TypegenError &&
        error.details?.status === 404 &&
        error.details?.code !== "PROJECT_NOT_FOUND"
      ) {
        return undefined;
      }
      if (error instanceof TypegenError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Request timeout after ${this.timeout}ms`,
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(error, "Failed to fetch project locales", ErrorCodes.API_CONNECTION_FAILED);
    }

    const locales = isRecord(body) ? body.locales : undefined;
    if (
      !Array.isArray(locales) ||
      !locales.every((l) => isRecord(l) && typeof l.code === "string")
    ) {
      throw invalidResponse("project locales");
    }
    return locales.map((l) => (l as { code: string }).code);
  }

  /**
   * Fetch project namespaces from TMS
   * GET /v1/projects/:projectId/namespaces
   */
  async fetchNamespaces(): Promise<NamespaceInfo[]> {
    const project = await this.getProjectInfo();
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.projectNamespaces(project.id)}`;

    try {
      const namespaces = await this.requestJson<NamespaceInfo[]>(
        url,
        { method: "GET", headers: this.authHeaders() },
        { failure: "Failed to fetch namespaces", forbidden: "Access denied to project namespaces" },
      );
      if (!Array.isArray(namespaces)) {
        throw new TypegenError(
          "Invalid namespaces response: expected an array",
          ErrorCodes.API_INVALID_RESPONSE,
        );
      }

      return namespaces;
    } catch (error) {
      if (error instanceof TypegenError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Request timeout after ${this.timeout}ms`,
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(error, "Failed to fetch namespaces", ErrorCodes.API_CONNECTION_FAILED);
    }
  }

  /**
   * Push translations to TMS
   * POST /v1/projects/:projectId/import/commit
   */
  async pushTranslations(options: PushTranslationsOptions): Promise<PushResult> {
    const project = await this.getProjectInfo();
    const remote =
      options.preloadedRemote ??
      (options.forceMode === "keep" || options.forceMode === "abort"
        ? await this.fetchTranslations()
        : undefined);

    const result: PushResult = {
      created: 0,
      valuesCreated: 0,
      updated: 0,
      skipped: 0,
      skippedLocales: [],
      detailed: false,
    };
    const conflictCount = remote ? countConflicts(options.translations, remote.translations) : 0;

    if (options.forceMode === "abort" && conflictCount > 0) {
      throw new TypegenError(
        `Conflict detected for ${counted(conflictCount, "translation")}. Use --force-mode override or keep.`,
        ErrorCodes.CONFLICT,
      );
    }

    const total = countTranslationValues(options.translations);
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.projectImportCommit(project.id)}`;
    try {
      // retryTransient: false — a commit that failed after send may already be
      // applied. A 409 TRANSACTION_CONFLICT is the exception: the platform
      // rolled it back and says so, so it is sent once more.
      const commit = () =>
        this.requestJson<BulkImportResponse>(
          url,
          {
            method: "POST",
            headers: this.authHeaders(),
            body: JSON.stringify({
              namespaces: toNamespaceImportData(options.translations),
              options: {
                conflictResolution: toImportConflictResolution(options.forceMode),
                createNamespaces: true,
                deleteOrphans: false,
                // Left out when undefined: JSON drops the field.
                scheduleAutoMt: options.scheduleAutoMt,
              },
            }),
          },
          {
            retryTransient: false,
            failure: "Failed to push translations",
            forbidden: "Access denied to this project",
            scopeHint: "comvi push needs an API key with the translations:write scope.",
            unansweredHint:
              "If the request reached the platform, the push may have been applied: check with " +
              "'comvi pull --dry-run' before pushing again.",
            restrictedHint:
              "A key limited to some locales cannot create a namespace: the push names a namespace the project does not have yet. " +
              "Create it with a key without locale limits (push it once with that key, or add it in the project), then push again.",
            timeoutMs: this.commitTimeout,
          },
        );
      let body: BulkImportResponse;
      try {
        body = await commit();
      } catch (error) {
        if (!isRolledBackConflict(error)) throw error;
        await delay(RETRY_BASE_DELAY_MS);
        body = await commit();
      }
      if (
        !isRecord(body) ||
        typeof body.success !== "boolean" ||
        !isRecord(body.stats) ||
        typeof body.stats.keysCreated !== "number" ||
        (body.errors !== undefined && !Array.isArray(body.errors))
      ) {
        throw invalidResponse("import commit");
      }
      if (!body.success) {
        // Conflicts the platform found under its lock: values changed since
        // the CLI compared (the preview, or the keep/abort pre-check).
        const conflicts = (body.errors ?? []).filter((e) => /^Conflict\b/i.test(e.message));
        if (conflicts.length > 0 && conflicts.length === body.errors?.length) {
          const names = conflicts.slice(0, 5).map((e) => `${e.namespace}:${e.key}`);
          const more = conflicts.length > names.length ? ", …" : "";
          const one = conflicts.length === 1;
          throw new TypegenError(
            `${conflicts.length} ${one ? "value" : "values"} changed on the platform since this push read them ` +
              `(${names.join(", ")}${more}). Nothing was written; run the push again to resolve ${one ? "it" : "them"}.`,
            ErrorCodes.CONFLICT,
          );
        }
        const firstError = body.errors?.[0];
        const conflict = body.errors?.some((e) => /^Conflict\b/i.test(e.message)) ?? false;
        throw new TypegenError(
          firstError
            ? `Failed to push translations: ${firstError.namespace}:${firstError.key} ${scrubUrls(String(firstError.message), url, this.apiBaseUrl)}`
            : "Failed to push translations",
          conflict ? ErrorCodes.CONFLICT : ErrorCodes.VALIDATION_FAILED,
        );
      }

      // A platform without translationsSkipped reported skipped conflicts as
      // translationsUpdated and updates as created: only the key count holds.
      const stats = body.stats;
      const detailed = typeof stats.translationsSkipped === "number";
      result.created = stats.keysCreated;
      result.valuesCreated = detailed ? stats.translationsCreated : 0;
      result.updated = detailed ? stats.translationsUpdated : 0;
      result.skipped = detailed
        ? (stats.translationsSkipped ?? 0)
        : options.forceMode === "keep"
          ? conflictCount
          : 0;
      result.skippedLocales = detailed ? (stats.skippedLocales ?? []) : [];
      result.detailed = detailed;

      options.onProgress?.({
        total,
        completed: total,
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
      });

      return result;
    } catch (error) {
      if (error instanceof TypegenError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Push timed out after ${this.commitTimeout}ms: the platform may still have applied it. ` +
            "Check with 'comvi pull --dry-run' before pushing again; raise COMVI_TIMEOUT_MS for a very large catalog.",
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(error, "Failed to push translations", ErrorCodes.API_CONNECTION_FAILED);
    }
  }

  /**
   * Machine-translate the values that are missing on the platform, or with
   * `dryRun` only count them.
   * POST /v1/projects/:projectId/mt/fill
   *
   * An enqueue is never retried: a request that failed after it was sent may
   * have started jobs. A dry run changes nothing and is retried like a read.
   * Errors keep the platform's `code` and `meta` (`MT_FILL_LIMIT` with the
   * pairs and estimate, `LIMIT_EXCEEDED` with the jobs already in flight).
   */
  async fillMissing(body: MtFillRequest): Promise<MtFillResponse> {
    const project = await this.getProjectInfo();
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.projectMtFill(project.id)}`;
    // A dry run only counts, so it keeps the read budget; an enqueue is a write.
    const timeoutMs = body.dryRun === true ? this.timeout : this.writeTimeout;

    const request = () =>
      this.requestJson<unknown>(
        url,
        { method: "POST", headers: this.authHeaders(), body: JSON.stringify(body) },
        {
          retryTransient: body.dryRun === true,
          failure: "Failed to request machine translation",
          timeoutMs,
        },
      );

    let response: unknown;
    try {
      // A 409 MT_FILL_BUSY enqueued nothing: another fill held the project's
      // lock. That one, and only that one, is asked again, 1 s then 3 s later.
      const waits = [1_000, 3_000];
      for (let attempt = 0; ; attempt++) {
        try {
          response = await request();
          break;
        } catch (error) {
          if (!isFillBusy(error) || attempt === waits.length) throw error;
          await delay(waits[attempt]);
        }
      }
    } catch (error) {
      if (isFillBusy(error)) {
        throw new TypegenError(
          "The project is busy with another translation request; try again.",
          error.code,
          error,
          error.details,
        );
      }
      if (error instanceof TypegenError) {
        throw fillError(error);
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Request timeout after ${timeoutMs}ms`,
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(
        error,
        "Failed to request machine translation",
        ErrorCodes.API_CONNECTION_FAILED,
      );
    }

    if (!isMtFillResponse(response)) {
      throw invalidResponse("mt/fill");
    }
    return response;
  }

  /**
   * The status of one MT job, or `null` when the platform no longer has it
   * (finished jobs are evicted) or never had it in this project.
   * GET /v1/projects/:projectId/keys/batch/mt/:jobId/status
   *
   * Not retried here: the caller polls under its own request budget and asks
   * again on its next turn.
   */
  async getMtJobStatus(
    jobId: string,
    options: { timeoutMs?: number } = {},
  ): Promise<MtJobStatus | null> {
    const project = await this.getProjectInfo();
    const url = `${this.apiBaseUrl}${API_ENDPOINTS.projectMtJobStatus(project.id, jobId)}`;
    // Never longer than the client's own read timeout.
    const timeoutMs = Math.min(options.timeoutMs ?? this.timeout, this.timeout);

    let response: unknown;
    try {
      response = await this.requestJson<unknown>(
        url,
        { method: "GET", headers: this.authHeaders() },
        {
          retryTransient: false,
          failure: `Failed to read machine translation job ${jobId}`,
          forbidden: `Access denied to machine translation job ${jobId}`,
          timeoutMs,
        },
      );
    } catch (error) {
      if (
        error instanceof TypegenError &&
        error.details?.status === 404 &&
        error.details?.code !== "PROJECT_NOT_FOUND"
      ) {
        return null;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new TypegenError(
          `Request timeout after ${timeoutMs}ms`,
          ErrorCodes.API_TIMEOUT,
          error,
        );
      }
      throw wrapError(
        error,
        `Failed to read machine translation job ${jobId}`,
        ErrorCodes.API_CONNECTION_FAILED,
      );
    }

    if (!isMtJobStatus(response, jobId)) {
      throw invalidResponse("MT job status");
    }
    return response;
  }

  /**
   * Check if the API is reachable and credentials are valid
   */
  async validateConnection(): Promise<boolean> {
    try {
      await this.validateApiKey();
      return true;
    } catch {
      return false;
    }
  }

  private async getProjectInfo(): Promise<ProjectInfo> {
    if (this.projectInfo) {
      return this.projectInfo;
    }

    this.projectInfoPromise ??= this.validateApiKey().finally(() => {
      this.projectInfoPromise = undefined;
    });

    return this.projectInfoPromise;
  }
}

/**
 * The whole answer, before anything is planned from it: locale names are strings, every
 * namespace and locale level is an object, and every value is a string. A `null` catalog
 * used to become `{}` and a pull wrote it over a good local file.
 */
function isTranslationsResponse(body: unknown): body is ApiTranslationsResponse {
  if (!isRecord(body) || !Array.isArray(body.locales) || !isRecord(body.namespaces)) return false;
  if (!body.locales.every((locale) => typeof locale === "string")) return false;
  return Object.values(body.namespaces).every(
    (locales) =>
      isRecord(locales) &&
      Object.values(locales).every(
        (values) => isRecord(values) && Object.values(values).every((v) => typeof v === "string"),
      ),
  );
}

function normalizeTranslationsResponse(response: ApiTranslationsResponse): TranslationsResponse {
  // All three levels are keyed by names the CLI does not control — the server
  // chose the locales and namespaces, the project chose the keys — so all
  // three are null-prototype maps, and `Object.entries` reads own keys only.
  // The key level matters as much as the other two: a local key named
  // `constructor` compared against a plain remote catalog found an inherited
  // function and counted as a conflict against a key the remote never had.
  const translations: TranslationData = emptyDictionary();
  const namespaceNames = Object.keys(response.namespaces);

  for (const [namespace, locales] of Object.entries(response.namespaces)) {
    for (const [locale, values] of Object.entries(locales)) {
      translations[locale] ??= emptyDictionary();
      translations[locale][namespace] = dictionaryFrom(values);
    }
  }

  return {
    locales: response.locales,
    namespaces: namespaceNames,
    translations,
  };
}

function countConflicts(local: TranslationData, remote: TranslationData): number {
  let conflicts = 0;

  for (const [locale, namespaces] of Object.entries(local)) {
    for (const [namespace, keys] of Object.entries(namespaces)) {
      const remoteKeys = ownValue(ownValue(remote, locale), namespace);

      for (const [key, value] of Object.entries(keys)) {
        // Own key only: `remoteKeys["toString"]` on a plain object answers with
        // an inherited function for a key the remote catalog does not have.
        const remoteValue = ownValue(remoteKeys, key);
        if (remoteValue !== undefined && remoteValue !== value) {
          conflicts++;
        }
      }
    }
  }

  return conflicts;
}

/** `map[key]`, but only when `key` is the map's own — never an inherited member. */
function ownValue<T>(map: Record<string, T> | undefined, key: string): T | undefined {
  return map && hasOwnKey(map, key) ? map[key] : undefined;
}

function countTranslationValues(translations: TranslationData): number {
  let total = 0;

  for (const namespaces of Object.values(translations)) {
    for (const keys of Object.values(namespaces)) {
      total += Object.keys(keys).length;
    }
  }

  return total;
}

function toNamespaceImportData(
  translations: TranslationData,
): Record<string, Record<string, Record<string, string>>> {
  // Same reason as `normalizeTranslationsResponse`: the namespace names come
  // from the project's own directory layout, not from this code.
  const namespaces: Record<string, Record<string, Record<string, string>>> = emptyDictionary();

  for (const [locale, namespaceMap] of Object.entries(translations)) {
    for (const [namespace, keys] of Object.entries(namespaceMap)) {
      namespaces[namespace] ??= emptyDictionary();
      namespaces[namespace][locale] = keys;
    }
  }

  return namespaces;
}

function toImportConflictResolution(
  forceMode: Exclude<ForceMode, "ask">,
): "keep_local" | "keep_server" | "fail" {
  switch (forceMode) {
    case "override":
      return "keep_local";
    case "keep":
      return "keep_server";
    case "abort":
      return "fail";
  }
}

function isProjectId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidResponse(what: string): TypegenError {
  return new TypegenError(
    `The platform's ${what} response is not in the expected shape`,
    ErrorCodes.API_INVALID_RESPONSE,
  );
}

/**
 * A 404 that is not about the project means the route is missing: an older
 * platform. A 403 other than a credit limit names the scope when the platform
 * says the key lacks it.
 */
function fillError(error: TypegenError): TypegenError {
  const status = error.details?.status;
  const code = error.details?.code;
  if (status === 404 && code !== "PROJECT_NOT_FOUND") {
    return new TypegenError(
      "The platform does not support comvi translate: POST mt/fill answered 404. " +
        "Update the platform, or check apiBaseUrl.",
      ErrorCodes.API_UNSUPPORTED,
      error,
      error.details,
    );
  }
  const meta = error.details?.meta;
  // Only a refused permission names a required scope.
  if (isRecord(meta) && meta.requiredScope === "mt:use") {
    return new TypegenError(
      `${error.message}. comvi translate needs an API key with the mt:use scope ` +
        '("Machine translation (uses credits)"). A key\'s scopes cannot be changed: create a new key with it.',
      error.code,
      error.cause,
      error.details,
    );
  }
  return error;
}

/** Only a TypegenError carries `details`; a network failure has none. */
function isFillBusy(error: unknown): error is TypegenError {
  const details = (error as { details?: Readonly<Record<string, unknown>> }).details;
  return details?.status === 409 && details.code === "MT_FILL_BUSY";
}

/** A commit the platform rolled back on a deadlock and marked safe to retry. */
function isRolledBackConflict(error: unknown): boolean {
  return (
    error instanceof TypegenError &&
    error.details?.status === 409 &&
    error.details?.code === "TRANSACTION_CONFLICT"
  );
}
