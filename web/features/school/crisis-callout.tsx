import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

type CrisisCalloutProps = {
  message: string
  title?: string
  className?: string
}

export function CrisisCallout({ message, title, className }: CrisisCalloutProps) {
  return (
    <Alert variant="destructive" className={cn(className)}>
      {title ? <AlertTitle>{title}</AlertTitle> : null}
      <AlertDescription className="whitespace-pre-wrap">{message}</AlertDescription>
    </Alert>
  )
}
