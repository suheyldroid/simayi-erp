import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { locale } from '@/lib/i18n'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function sleep(ms: number = 1000) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Sliding window of page numbers for pagination.
 * @param currentPage - Current page number (1-based)
 * @param totalPages - Total number of pages
 * @param size - How many page buttons to show
 * @returns Page numbers, or an empty array when there are no pages
 *
 * Examples with the default size:
 * - `(5, 10)` → `[4, 5, 6]`
 * - `(1, 10)` → `[1, 2, 3]`
 * - `(10, 10)` → `[8, 9, 10]`
 * - `(2, 3)` → `[1, 2, 3]`
 * - `(1, 0)` → `[]`
 */
export function getPageWindow(
  currentPage: number,
  totalPages: number,
  size = 3
): number[] {
  if (totalPages <= 0) return []
  if (totalPages <= size)
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  const start = Math.min(Math.max(currentPage - 1, 1), totalPages - size + 1)
  return Array.from({ length: size }, (_, index) => start + index)
}

/**
 * Initials from a display name: first character of the first word + first
 * character of the last word. One word only: first two characters. Empty: `?`.
 */
export function getDisplayNameInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toLocaleUpperCase(locale)
  }
  const first = parts[0][0] ?? ''
  const last = parts[parts.length - 1]?.[0] ?? ''
  return (first + last).toLocaleUpperCase(locale)
}
