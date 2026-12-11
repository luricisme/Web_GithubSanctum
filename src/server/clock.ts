import { getRuntimeConfig } from "@/lib/env";

/**
 * The current time. In the fixture stack it is the fixed SANCTUM_FIXED_NOW, so relative times and
 * stored timestamps are the same on every run; elsewhere it is the real clock. Every timestamp the
 * app writes or shows comes from here, never from `new Date()`.
 */
export function now(): Date {
  return getRuntimeConfig().fixedNow ?? new Date();
}
