export const VISION_MAX_ATTEMPTS: number

export function retryDelayMs(attempt: number, retryAfter?: string | null): number

export interface RetryResult {
  response: Response
  calls: number
  rateLimited?: boolean
}

export function fetchVisionWith429Retry(
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  url: string,
  init: RequestInit,
  options?: {
    sleep?: (ms: number) => Promise<void>
    onBackoff?: (attempt: number, waitMs: number) => void
  },
): Promise<RetryResult>
