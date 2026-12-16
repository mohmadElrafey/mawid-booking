import type { ReactNode } from 'react'

function Icon({ children, mirrored = false }: { children: ReactNode; mirrored?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={mirrored ? 'shrink-0 rtl:-scale-x-100' : 'shrink-0'}
    >
      {children}
    </svg>
  )
}

export const CloseIcon = () => <Icon><path d="M5 5l10 10M15 5L5 15" /></Icon>
export const PlusIcon = () => <Icon><path d="M10 4v12M4 10h12" /></Icon>
export const ClockIcon = () => <Icon><circle cx="10" cy="10" r="7" /><path d="M10 6v4l2.5 2" /></Icon>
export const BackIcon = () => <Icon mirrored><path d="M12 4l-6 6 6 6" /></Icon>
export const OpenIcon = () => <Icon mirrored><path d="M8 5H5v10h10v-3M11 4h5v5M16 4l-7 7" /></Icon>
export const CheckIcon = () => <Icon><path d="M4 10.5l4 4 8-9" /></Icon>
