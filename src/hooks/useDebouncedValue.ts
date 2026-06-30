import { useEffect, useState } from "react";

export function useDebouncedValue<TValue>(value: TValue, delayMs = 250) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => { setDebouncedValue(value); }, delayMs);

    return () => { window.clearTimeout(timeoutId); };
  }, [value, delayMs]);

  return debouncedValue;
}
