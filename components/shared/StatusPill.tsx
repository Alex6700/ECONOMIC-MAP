import type { ThemeStatus } from '@/lib/engine/types'

interface Props {
  status: ThemeStatus
}

export default function StatusPill({ status }: Props) {
  return (
    <span className={`status-pill ${status}`}>
      {status}
    </span>
  )
}
