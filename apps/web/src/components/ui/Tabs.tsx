import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ComponentPropsWithoutRef } from 'react'

export const Tabs = TabsPrimitive.Root

export function TabsList({
  className = '',
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={`grid border-b border-hairline ${className}`}
      {...props}
    />
  )
}

export function TabsTrigger({
  className = '',
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={`border-b-2 border-transparent py-3.5 text-center text-[13px] text-ink-muted transition-colors hover:text-ink data-[state=active]:border-ink data-[state=active]:font-medium data-[state=active]:text-ink ${className}`}
      {...props}
    />
  )
}

export const TabsContent = TabsPrimitive.Content
