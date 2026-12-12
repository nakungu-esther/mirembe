import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

/** Brand-styled toasts. Mirembe has a single light theme, so no theme provider is needed. */
const Toaster = (props: ToasterProps) => (
  <Sonner
    theme="light"
    position="bottom-right"
    className="toaster group"
    icons={{
      success: <CircleCheckIcon className="size-[18px] text-forest-600" />,
      info: <InfoIcon className="size-[18px] text-forest-500" />,
      warning: <TriangleAlertIcon className="size-[18px] text-ember-500" />,
      error: <OctagonXIcon className="size-[18px] text-red-600" />,
      loading: <Loader2Icon className="size-[18px] animate-spin text-forest-600" />,
    }}
    toastOptions={{
      classNames: {
        toast: "!rounded-xl !border-cream-300 !shadow-raised !font-sans !gap-3",
        title: "!font-semibold !text-forest-900",
        description: "!text-ink-muted",
      },
    }}
    style={
      {
        "--normal-bg": "var(--popover)",
        "--normal-text": "var(--popover-foreground)",
        "--normal-border": "var(--border)",
        "--border-radius": "var(--radius)",
      } as React.CSSProperties
    }
    {...props}
  />
)

export { Toaster }
