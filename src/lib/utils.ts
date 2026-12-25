import { clsx, type ClassValue } from "clsx";
// FIX BUG-F07: tailwind-merge is now a declared dependency in package.json.
// Import directly instead of using a try/catch require guard.
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind classes, resolving conflicts correctly.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

