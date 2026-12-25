import { useEffect, useState } from "react";

export function useLate(value: string): string {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLate(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return late;
}
