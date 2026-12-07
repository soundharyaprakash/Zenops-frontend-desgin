/**
 * Safe browser localStorage helpers:
 * - Wraps all getItem / JSON.parse reads so corrupted data falls back cleanly without crashing.
 * - Wraps all setItem / removeItem writes so QuotaExceededError or private browsing
 *   never crashes, notifies the UI once via a non-blocking event, and lets state continue in memory.
 */

export const STORAGE_QUOTA_EVENT = "zenops:storage-quota-exceeded";
export const STORAGE_QUOTA_TOAST_MESSAGE =
  "Browser storage is full, changes may not be saved";

let hasNotifiedQuotaExceeded = false;

export function resetQuotaNotificationFlag(): void {
  hasNotifiedQuotaExceeded = false;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === "QuotaExceededError" ||
    e.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === "string" && e.message.toLowerCase().includes("quota"))
  );
}

function notifyQuotaOnce(): void {
  if (hasNotifiedQuotaExceeded) return;
  hasNotifiedQuotaExceeded = true;
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(
        new CustomEvent(STORAGE_QUOTA_EVENT, {
          detail: { message: STORAGE_QUOTA_TOAST_MESSAGE },
        })
      );
    } catch {
      // ignore CustomEvent errors in constrained runtimes
    }
  }
}

export function safeGetItem(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(
  key: string,
  value: string,
  onQuotaExceeded?: () => void
): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      if (onQuotaExceeded) {
        try {
          onQuotaExceeded();
        } catch {
          // ignore
        }
      }
      notifyQuotaOnce();
    }
    return false;
  }
}

export function safeRemoveItem(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function safeGetJson<T>(
  key: string,
  fallback: T,
  validator?: (parsed: unknown) => parsed is T
): T {
  const raw = safeGetItem(key);
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (validator && !validator(parsed)) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function safeSetJson(
  key: string,
  value: unknown,
  onQuotaExceeded?: () => void
): boolean {
  try {
    const serialized = JSON.stringify(value);
    return safeSetItem(key, serialized, onQuotaExceeded);
  } catch {
    return false;
  }
}
