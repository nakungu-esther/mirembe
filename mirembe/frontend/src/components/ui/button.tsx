import * as React from "react"
import { Children, Fragment, isValidElement } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { useLanguage } from "@/i18n/LanguageProvider"
import { translateText } from "@/i18n/translate"
import { cn } from "@/lib/utils"

function translateChildren(children: React.ReactNode): React.ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') return translateText(child);
    if (isValidElement<{ children?: React.ReactNode }>(child) && child.type === Fragment) {
      return <Fragment>{translateChildren(child.props.children)}</Fragment>;
    }
    return child;
  });
}

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Primary purple: the one main action in a view.
        default: "bg-brand-600 text-white shadow-[0_1px_2px_rgb(61_23_109/0.25)] hover:bg-brand-700 active:bg-brand-800",
        // High-emphasis action on dark (purple or black) surfaces.
        accent: "bg-white text-brand-800 shadow-[0_1px_2px_rgb(0_0_0/0.2)] hover:bg-brand-50 active:bg-brand-100",
        // Secondary: outlined.
        outline: "border border-mist-400 bg-white text-ink shadow-card hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 active:bg-brand-100",
        // Soft purple, for secondary actions that should still stand out.
        secondary: "bg-brand-100 text-brand-800 hover:bg-brand-200/70 active:bg-brand-200",
        // Subtle: toolbars, row actions.
        ghost: "text-ink-muted hover:bg-brand-50 hover:text-brand-800 active:bg-brand-100",
        destructive: "bg-destructive text-white hover:bg-[#991b13] active:bg-[#7f1610] focus-visible:ring-destructive",
        "destructive-outline": "border border-red-200 bg-white text-red-700 hover:bg-red-50 active:bg-red-100",
        link: "h-auto px-0 text-brand-600 underline-offset-4 hover:text-brand-800 hover:underline",
        // Quiet button on dark surfaces.
        "on-dark": "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15 active:bg-white/20",
      },
      size: {
        default: "h-9 px-3.5 has-[>svg]:px-3",
        xs: "h-7 gap-1 rounded-md px-2.5 text-xs has-[>svg]:px-2 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-8 gap-1.5 rounded-md px-3 text-[13px] has-[>svg]:px-2.5",
        lg: "h-11 px-5 text-[15px] has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-7 rounded-md [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8 rounded-md",
        "icon-lg": "size-11",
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
  children,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  useLanguage();
  const Comp = asChild ? Slot.Root : "button"
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {asChild ? children : translateChildren(children)}
    </Comp>
  )
}

export { Button, buttonVariants }
