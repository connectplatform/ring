import * as React from "react"
import * as SwitchPrimitives from "@radix-ui/react-switch"

import { cn } from "@/lib/utils"

interface SwitchProps extends React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root> {
  ref?: React.Ref<React.ComponentRef<typeof SwitchPrimitives.Root>>
}

/**
 * Switch component - React 19 optimized with ref as prop
 * 
 * A toggle switch component built on top of Radix UI's Switch primitive.
 * 
 * @component
 * @example
 * // Basic usage
 * <Switch onCheckedChange={(checked) => console.log(checked)} />
 * 
 * // With custom styling
 * <Switch className="custom-switch-class" />
 *
 * User steps:
 * 1. Import the Switch component
 * 2. Use the Switch component in your JSX
 * 3. Optionally, provide an onCheckedChange handler to respond to state changes
 * 4. Optionally, provide custom className for styling
 *
 * @param {Object} props - The component props
 * @param {string} [props.className] - Additional CSS classes to apply to the switch
 * @param {function} [props.onCheckedChange] - Callback function when the switch state changes
 * @param {...any} props - Any other props are passed directly to the underlying Radix UI Switch component
 */
function Switch({ className, ref, ...props }: SwitchProps) {
  return (
    <SwitchPrimitives.Root
      className={cn('ring-switch', className)}
      {...props}
      ref={ref}
    >
      <SwitchPrimitives.Thumb className="ring-switch-thumb pointer-events-none" />
    </SwitchPrimitives.Root>
  )
}

// Set the display name for the Switch component
Switch.displayName = SwitchPrimitives.Root.displayName

export { Switch }

