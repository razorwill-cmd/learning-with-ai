// shadcn/ui use-highlighted-code (radix-nova registry), optimized to skip tokenization when disabled
// and cache completed lines in a ref rather than calling setState during render.
import * as React from "react"

import { loadHighlighter } from "@/src/lib/highlighter"

export function useHighlightedCode(value: string, language: string, enabled = true) {
  // A trailing newline would render as an extra empty line.
  const code = value.endsWith("\n") ? value.slice(0, -1) : value
  const [loaded, setLoaded] = React.useState<{
    language: string
    highlighter: Awaited<ReturnType<typeof loadHighlighter>>
  } | null>(null)
  const highlighter = loaded?.language === language ? loaded.highlighter : null

  React.useEffect(() => {
    if (!enabled) return
    let cancelled = false

    loadHighlighter(language)
      .then((next) => {
        if (!cancelled) {
          setLoaded({ language, highlighter: next })
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [language, enabled])

  // Cache complete highlighted lines in a ref so streaming appends only tokenize new lines
  // without forcing an extra synchronous setState re-render.
  const cache = React.useRef<{
    highlighter: typeof highlighter
    text: string
    lines: React.ReactNode[]
    state?: Parameters<NonNullable<typeof highlighter>["highlight"]>[1]
  }>({ highlighter: null, text: "", lines: [] })

  return React.useMemo(() => {
    if (!enabled || !highlighter) {
      return code.split("\n")
    }

    let next = cache.current
    if (next.highlighter !== highlighter || !code.startsWith(next.text)) {
      next = { highlighter, text: "", lines: [] }
    }

    const end = code.lastIndexOf("\n") + 1
    if (end > next.text.length) {
      const result = highlighter.highlight(
        code.slice(next.text.length, end - 1),
        next.state
      )
      next = {
        highlighter,
        text: code.slice(0, end),
        lines: [...next.lines, ...result.lines],
        state: result.state,
      }
      cache.current = next
    }

    const tail = code.slice(end)
    return [...next.lines, highlighter.highlight(tail, next.state).lines[0]]
  }, [code, enabled, highlighter])
}
