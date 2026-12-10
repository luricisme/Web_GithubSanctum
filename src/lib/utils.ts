import { clsx, type ClassValue } from "clsx";

// Joins class names. It does not resolve conflicts between utilities (the shadcn `cn` package
// does, but ships its whole Tailwind config and compiles it in the browser, which cost about
// 100 ms of main-thread time on a throttled phone). Components therefore keep their defaults
// free of anything a caller overrides.
export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}
