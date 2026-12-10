// A small, safe reader for the markdown GitHub issues and pull requests are written in. It makes data (no HTML is ever passed
// through), so the page can draw it as elements. Only http(s) links are kept.

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "bold"; items: Inline[] }
  | { kind: "italic"; items: Inline[] }
  | { kind: "link"; href: string; items: Inline[] }

export type Block =
  | { kind: "heading"; level: number; items: Inline[] }
  | { kind: "paragraph"; items: Inline[] }
  | { kind: "code"; text: string; lang: string }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "list"; ordered: boolean; items: { checked: boolean | null; items: Inline[] }[] }
  | { kind: "rule" }

const safeHref = (href: string) => (/^https?:\/\/[^\s<>"]+$/i.test(href) ? href : null)

/** Bold, italic, code and links inside one run of text. */
export function inline(text: string): Inline[] {
  const out: Inline[] = []
  // code first, then links, then bare links, then bold, then italic: the earliest match wins
  const pattern = /`([^`\n]+)`|!?\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>"')]+[^\s<>"')\].,;:!?])|\*\*([^*\n]+)\*\*|__([^_\n]+)__|(?<![\w*])\*([^*\s][^*\n]*)\*(?![\w*])|(?<![\w_])_([^_\s][^_\n]*)_(?![\w_])/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) out.push({ kind: "text", text: text.slice(last, match.index) })
    last = match.index + match[0].length
    if (match[1] !== undefined) out.push({ kind: "code", text: match[1] })
    else if (match[3] !== undefined) {
      const href = safeHref(match[3])
      const label = match[2] || match[3]
      out.push(href && !match[0].startsWith("!") ? { kind: "link", href, items: [{ kind: "text", text: label }] } : { kind: "text", text: match[0].startsWith("!") ? `[image: ${match[2] || "picture"}]` : label })
    } else if (match[4] !== undefined) out.push({ kind: "link", href: match[4], items: [{ kind: "text", text: match[4] }] })
    else if (match[5] !== undefined || match[6] !== undefined) out.push({ kind: "bold", items: inline(match[5] ?? match[6]) })
    else out.push({ kind: "italic", items: inline(match[7] ?? match[8]) })
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) })
  return out
}

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

/** Blocks of markdown: headings, lists (with task boxes), code, quotes, paragraphs. */
export function markdown(source: string): Block[] {
  const lines = source
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const fence = line.match(/^\s*(`{3,}|~{3,})\s*([\w+-]*)/)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++])
      i++
      blocks.push({ kind: "code", text: body.join("\n"), lang: fence[2] })
      continue
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/)
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, items: inline(heading[2]) })
      i++
      continue
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ kind: "rule" })
      i++
      continue
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = []
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""))
      blocks.push({ kind: "quote", blocks: markdown(body.join("\n")) })
      continue
    }
    const first = line.match(LIST)
    if (first) {
      const ordered = /\d/.test(first[2])
      const items: { checked: boolean | null; items: Inline[] }[] = []
      while (i < lines.length) {
        const item = lines[i].match(LIST)
        if (item) {
          const task = item[3].match(/^\[([ xX])\]\s+(.*)$/)
          items.push({ checked: task ? task[1] !== " " : null, items: inline(task ? task[2] : item[3]) })
          i++
        } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) {
          // a wrapped line belongs to the item above
          const above = items[items.length - 1]
          above.items = [...above.items, { kind: "text", text: " " }, ...inline(lines[i].trim())]
          i++
        } else break
      }
      blocks.push({ kind: "list", ordered, items })
      continue
    }
    const body: string[] = []
    while (i < lines.length && lines[i].trim() && !/^\s*(`{3,}|~{3,}|#{1,6}\s|>)/.test(lines[i]) && !LIST.test(lines[i])) body.push(lines[i++].trim())
    // GitHub keeps the line breaks of an issue, so they stay
    blocks.push({ kind: "paragraph", items: inline(body.join("\n")) })
  }
  return blocks
}
