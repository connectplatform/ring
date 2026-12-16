import Link from 'next/link'
import { cn } from '@/lib/utils'

type LoginGateCtaProps = {
  loginHref: string
  label: string
  className?: string
}

export function LoginGateCta({ loginHref, label, className }: LoginGateCtaProps) {
  return (
    <div className={cn('rounded-xl border border-dashed p-6 text-center', className)}>
      <Link
        href={loginHref}
        className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        {label}
      </Link>
    </div>
  )
}
