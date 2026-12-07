import { useState, useEffect } from "react";
import { safeGetJson, safeSetJson } from "@/lib/storage";

/**
 * Custom hook to sync component state with browser localStorage.
 */
export function useLocalStorage<T>(key: string, initialValue: T): [T, (value: T | ((val: T) => T)) => void] {
  const [storedValue, setStoredValue] = useState<T>(() => {
    if (typeof window === "undefined") {
      return initialValue;
    }
    return safeGetJson<T>(key, initialValue);
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      safeSetJson(key, storedValue);
    }
  }, [key, storedValue]);

  return [storedValue, setStoredValue];
}
