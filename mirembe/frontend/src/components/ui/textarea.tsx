import * as React from "react"
import { useLanguage } from "@/i18n/LanguageProvider"
import { translateText } from "@/i18n/translate"
import { cn } from "@/lib/utils"

function Textarea({ className, placeholder, ...props }: React.ComponentProps<"textarea">) {
  useLanguage();
  return (
    <textarea
      data-slot="textarea"
      placeholder={typeof placeholder === 'string' ? translateText(placeholder) : placeholder}
      className={cn(
        "flex field-sizing-content min-h-24 w-full rounded-lg border border-input bg-white px-3 py-2 leading-relaxed text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-brand-600/15 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
