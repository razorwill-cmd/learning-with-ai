import { useSyncExternalStore } from "react"
import { Toaster as Sonner } from "sonner"

type ToasterProps = React.ComponentProps<typeof Sonner>

// The app's own Light/Dark/Mixed switch, in place of next-themes (Mixed pages are light).
const subscribe = (done: () => void) => { window.addEventListener("themechange", done); return () => window.removeEventListener("themechange", done) }
const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light")

const Toaster = ({ ...props }: ToasterProps) => {
  const current = useSyncExternalStore(subscribe, theme)

  return (
    <Sonner
      theme={current}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
