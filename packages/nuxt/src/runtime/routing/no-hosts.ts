/**
 * `#build/comvi.hosts` for an app WITHOUT `comvi.domains` and `comvi.alternateLinks`: no scope,
 * no destination, no header, and none of their code.
 */
import type { RequestHosts } from "./hosts";

const NONE: RequestHosts = {};
export const useHosts = (_routing?: unknown, _compiled?: unknown): RequestHosts => NONE;
