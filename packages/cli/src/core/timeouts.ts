import { ErrorCodes, TypegenError } from "../utils/errors";

/** Every read: project, namespaces, translations, schema. */
export const DEFAULT_TIMEOUT_MS = 30_000;
/**
 * The push commit. A first push of a large catalog runs well past 30 s on the
 * platform, and a client that gives up first reports a failure for a push
 * that then lands anyway.
 */
export const DEFAULT_COMMIT_TIMEOUT_MS = 300_000;
/**
 * Every other write (the MT fill enqueue). A client timeout does not cancel a
 * write: a proxy that holds the request while the API restarts still delivers
 * it after the client gave up. So a write outlasts the server chain — longer
 * than Cloudflare's 125 s Proxy Read Timeout (a 524 can arrive about a second
 * later) — instead of reporting a failure for a write that then lands.
 */
export const DEFAULT_WRITE_TIMEOUT_MS = 150_000;

/** The largest delay `setTimeout` honours; a longer one fires after 1 ms. */
export const MAX_TIMER_MS = 2_147_483_647;

/**
 * A delay `setTimeout` honours as given. NaN, Infinity, zero, negatives and
 * anything above `MAX_TIMER_MS` all fire after about 1 ms instead.
 */
export function isValidTimeoutMs(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= MAX_TIMER_MS;
}

export interface Timeouts {
  timeout?: number;
  writeTimeout?: number;
  commitTimeout?: number;
}

/**
 * `COMVI_TIMEOUT_MS` sets the read timeout and can only lengthen writes and the
 * commit: raising it for a slow network must not cut a write short.
 */
export function timeoutsFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Timeouts {
  const raw = env.COMVI_TIMEOUT_MS;
  if (raw === undefined) {
    return {};
  }

  const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_TIMER_MS) {
    throw new TypegenError(
      `Invalid COMVI_TIMEOUT_MS: ${JSON.stringify(raw)} — expected a whole number of milliseconds from 1 to ${MAX_TIMER_MS}`,
      ErrorCodes.CONFIG_INVALID,
    );
  }
  return {
    timeout: value,
    writeTimeout: Math.max(value, DEFAULT_WRITE_TIMEOUT_MS),
    commitTimeout: Math.max(value, DEFAULT_COMMIT_TIMEOUT_MS),
  };
}
