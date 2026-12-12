import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 outline-none select-none focus-visible:ring-4 focus-visible:ring-ring/20 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Forest: the one primary action on a screen.
        default: "bg-forest-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(16_61_48/0.2)] hover:bg-forest-700",
        // Ember: high-emphasis call to action, mostly on dark or hero surfaces.
        accent: "bg-ember-400 text-forest-950 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(107_59_23/0.2)] hover:bg-ember-300",
        outline: "border border-cream-400 bg-white text-forest-800 shadow-card hover:border-forest-300 hover:bg-forest-50",
        secondary: "bg-forest-50 text-forest-800 hover:bg-forest-100",
        ghost: "text-ink-muted hover:bg-forest-50 hover:text-forest-800",
        destructive: "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20",
        "destructive-outline": "border border-red-200 bg-white text-red-700 hover:bg-red-50",
        link: "h-auto px-0 text-forest-600 underline-offset-4 hover:underline",
        // For dark (pine/forest) surfaces.
        "on-dark": "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
      },
      size: {
        default: "h-10 px-4 has-[>svg]:px-3.5",
        xs: "h-7 gap-1 rounded-lg px-2.5 text-xs has-[>svg]:px-2 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 gap-1.5 rounded-lg px-3.5 has-[>svg]:px-3",
        lg: "h-12 rounded-xl px-6 text-[15px] has-[>svg]:px-5",
        icon: "size-10",
        "icon-xs": "size-7 rounded-lg [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-9 rounded-lg",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
