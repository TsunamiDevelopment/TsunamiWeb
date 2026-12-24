"use client"

import { useCallback } from "react"
import { toast } from "sonner"

const STATUS_DURATION_MS = 6000
const errorPattern =
  /couldn.t|failed|permission|unable|not found|not authorized|cannot|invalid|required|already in use|select a |choose a |enter a |error|denied/i

export function useStatusNotice() {
  return useCallback((message: string) => {
    if (!message) return
    if (/ but /i.test(message)) {
      toast.warning(message, { duration: STATUS_DURATION_MS })
    } else if (errorPattern.test(message)) {
      toast.error(message, { duration: STATUS_DURATION_MS })
    } else {
      toast.success(message, { duration: STATUS_DURATION_MS })
    }
  }, [])
}
