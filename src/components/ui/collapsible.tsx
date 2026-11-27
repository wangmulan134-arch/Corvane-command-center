import * as React from "react";
import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";
import { cn } from "../../lib/utils";
export const Collapsible = CollapsiblePrimitive.Root;
export const CollapsibleTrigger = React.forwardRef<
  React.ElementRef<typeof CollapsiblePrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof CollapsiblePrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <CollapsiblePrimitive.Trigger
    ref={ref}
    className={cn("collapsible-trigger", className)}
    {...props}
  />
));
CollapsibleTrigger.displayName = "CollapsibleTrigger";
export const CollapsibleContent = CollapsiblePrimitive.Content;
