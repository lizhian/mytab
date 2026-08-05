import clsx from 'clsx'

export function SwitchIndicator({ checked }: { checked: boolean }) {
  return (
    <span
      className={clsx(
        'relative h-4 w-7 shrink-0 rounded-full transition-colors',
        checked ? 'bg-[var(--accent)]' : 'bg-black/16',
      )}
      aria-hidden="true"
    >
      <span
        className={clsx(
          'absolute left-0 top-0.5 size-3 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-3.5' : 'translate-x-0.5',
        )}
      />
    </span>
  )
}
