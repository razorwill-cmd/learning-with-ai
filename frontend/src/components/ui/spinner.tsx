// shadcn/ui Spinner (radix-nova).
import * as React from "react"
import { LoaderCircle } from "lucide-react"

import { cn } from "@/src/lib/utils"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <LoaderCircle
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }
