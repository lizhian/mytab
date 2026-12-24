const previewStyles = `
  :root {
    color-scheme: light;
    --bg: #ffffff;
    --surface: #f7f7f5;
    --surface-subtle: #fafaf9;
    --surface-hover: #f1f1ef;
    --border: rgba(55, 53, 47, 0.10);
    --border-strong: rgba(55, 53, 47, 0.18);
    --text-strong: #37352f;
    --text: #45433e;
    --text-secondary: #5f5e5a;
    --muted: #666560;
    --accent: #1d70c4;
    --accent-hover: #155aa0;
    --accent-soft: rgba(35, 131, 226, 0.12);
    --accent-ring: rgba(35, 131, 226, 0.38);
    --code-bg: #f5f5f3;
    --scrollbar-thumb: rgba(55, 53, 47, 0.28);
    --scrollbar-track: transparent;
    --radius-sm: 4px;
    --radius-md: 6px;
    --radius-lg: 8px;
  }

  * { box-sizing: border-box }

  html {
    overscroll-behavior-y: contain;
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
  }

  @supports not (scrollbar-color: auto) {
    html, pre, .zt-table-scroll { scrollbar-width: auto }
    html::-webkit-scrollbar, pre::-webkit-scrollbar, .zt-table-scroll::-webkit-scrollbar { width: 10px; height: 10px }
    html::-webkit-scrollbar-thumb, pre::-webkit-scrollbar-thumb, .zt-table-scroll::-webkit-scrollbar-thumb {
      border: 3px solid transparent;
      border-radius: 999px;
      background-clip: padding-box;
      background-color: var(--scrollbar-thumb);
    }
    html::-webkit-scrollbar-track, pre::-webkit-scrollbar-track, .zt-table-scroll::-webkit-scrollbar-track {
      background: var(--scrollbar-track);
    }
  }

  ::selection { background: rgba(35, 131, 226, 0.18) }

  body {
    margin: 0;
    padding: 16px 20px 28px;
    background: var(--bg);
    color: var(--text);
    font: 14px/1.7 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    text-rendering: optimizeLegibility;
    -webkit-font-smoothing: antialiased;
    overflow-wrap: anywhere;
  }

  #mainContent {
    display: grid;
    gap: 20px;
    max-width: 960px;
  }

  #mainContent > * { min-width: 0 }
  #mainContent > .side-col { order: 1 }

  /* Main column sections */
  .main-col .detail + .detail {
    margin-top: 22px;
    padding-top: 18px;
    border-top: 1px solid var(--border);
  }

  .detail-title {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.45;
    letter-spacing: 0.01em;
    color: var(--text-strong);
  }

  /* Article content & reproduction steps */
  .article-content { color: var(--text) }
  .article-content > :first-child { margin-top: 0 }
  .article-content > :last-child { margin-bottom: 0 }

  .article-content .stepTitle,
  .stepTitle {
    margin: 14px 0 5px;
    padding-left: 8px;
    border-left: 2.5px solid rgba(55, 53, 47, 0.26);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.5;
    color: var(--text-strong);
  }

  .article-content > .stepTitle:first-child { margin-top: 0 }

  p { margin: 0 0 8px }
  p:last-child { margin-bottom: 0 }

  h1, h2, h3, h4, h5, h6 {
    margin: 14px 0 6px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--text-strong);
  }
  h1 { font-size: 16px }
  h2 { font-size: 15px }
  h3 { font-size: 14.5px }
  h4, h5, h6 { font-size: 13.5px }

  strong, b { font-weight: 600; color: var(--text-strong) }

  ul, ol { margin: 6px 0 10px; padding-left: 20px }
  li { margin: 3px 0 }
  li > p { margin-bottom: 4px }

  blockquote {
    margin: 8px 0;
    padding: 6px 12px;
    border-left: 3px solid var(--border-strong);
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    background: var(--surface-subtle);
    color: var(--text-secondary);
  }

  hr {
    margin: 14px 0;
    border: 0;
    border-top: 1px solid var(--border);
  }

  /* Code & long text */
  code {
    padding: 1px 5px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--code-bg);
    color: var(--text-strong);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    font-size: 0.875em;
  }

  pre {
    margin: 8px 0;
    padding: 10px 12px;
    max-height: 380px;
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text-strong);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    font-size: 12.5px;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 2;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
  }

  pre code {
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: inherit;
  }

  /* Screenshots */
  img {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 8px 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }

  /* Tables inside main content */
  .zt-table-scroll {
    max-width: 100%;
    overflow-x: auto;
    margin: 8px 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
  }

  table { border-collapse: collapse; width: 100% }
  td, th { padding: 6px 8px; text-align: left; vertical-align: top }

  .zt-table-scroll > table { font-size: 12.5px; line-height: 1.5 }
  .zt-table-scroll th {
    background: var(--surface);
    color: var(--text-strong);
    font-weight: 600;
    border-bottom: 1px solid var(--border);
  }
  .zt-table-scroll tr + tr td,
  .zt-table-scroll tr + tr th { border-top: 1px solid rgba(55, 53, 47, 0.06) }
  .zt-table-scroll th + th,
  .zt-table-scroll td + td { border-left: 1px solid rgba(55, 53, 47, 0.06) }

  /* Attachments */
  .files-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }

  .files-list > li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    margin: 0;
    padding: 7px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    font-size: 13px;
    line-height: 1.45;
    color: var(--text-secondary);
    transition: background-color 140ms ease, border-color 140ms ease;
  }

  .files-list > li:hover {
    background: var(--surface);
    border-color: var(--border-strong);
  }

  .files-list a[data-safe-href] {
    font-weight: 500;
    text-decoration: none;
  }
  .files-list a[data-safe-href]:hover { text-decoration: underline }

  /* History list & comments */
  .histories-list {
    list-style: none;
    margin: 0;
    padding: 0;
    counter-reset: zt-history;
  }

  .histories-list > li {
    position: relative;
    counter-increment: zt-history;
    margin: 0;
    padding: 0 0 13px 34px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .histories-list > li:last-child { padding-bottom: 0 }

  .histories-list > li:not(:last-child)::after {
    content: "";
    position: absolute;
    left: 12px;
    top: 22px;
    bottom: 2px;
    width: 1px;
    background: var(--border);
  }

  .histories-list > li::before {
    content: counter(zt-history);
    box-sizing: border-box;
    position: absolute;
    left: 0;
    top: 2px;
    width: 25px;
    height: 17px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 15px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .comment {
    margin-top: 6px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-left: 2.5px solid rgba(29, 112, 196, 0.42);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    font-size: 13.5px;
    line-height: 1.65;
    white-space: normal;
  }

  .comment:empty { display: none }

  /* Disclosure controls (change details & bottom metadata sections) */
  summary {
    list-style: none;
    cursor: pointer;
    user-select: none;
  }
  summary::-webkit-details-marker { display: none }

  summary::before {
    content: "";
    width: 5px;
    height: 5px;
    flex-shrink: 0;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: rotate(-45deg);
    transition: transform 160ms ease;
  }

  details[open] > summary::before {
    transform: rotate(45deg) translate(-1px, -1px);
  }

  details::details-content {
    interpolate-size: allow-keywords;
    overflow: clip;
    contain: layout;
  }

  details:not([open])::details-content { block-size: 0 }

  /* Inline history change details */
  details.zt-changes { display: inline }

  details.zt-changes > summary {
    display: inline-flex;
    vertical-align: text-top;
    margin-inline-start: 6px;
    white-space: nowrap;
    align-items: center;
    gap: 3px;
    width: fit-content;
    padding: 0 4px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text-secondary);
    font-size: 10px;
    font-weight: 500;
    line-height: 14px;
    transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  }

  details.zt-changes > summary::before {
    width: 4px;
    height: 4px;
  }

  details.zt-changes > summary:hover {
    background: var(--surface-hover);
    border-color: var(--border-strong);
    color: var(--text-strong);
  }

  details.zt-changes[open] > summary {
    background: var(--surface-hover);
    color: var(--text-strong);
  }

  details.zt-changes > summary:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: 1px;
  }

  .history-changes {
    margin-top: 6px;
    padding: 8px 11px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.65;
  }

  .history-changes del {
    padding: 0 3px;
    border-radius: 3px;
    background: #fef3f2;
    color: #b42318;
    text-decoration: line-through;
  }

  .history-changes ins {
    padding: 0 3px;
    border-radius: 3px;
    background: #ecfdf3;
    color: #067647;
    text-decoration: none;
  }

  /* Bottom metadata collapsible sections */
  .side-col {
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface-subtle);
    overflow: clip;
  }

  .side-col:empty { display: none }

  .side-col .cell,
  .side-col .detail,
  .side-col .tabs,
  .side-col .tab-content {
    margin: 0;
    padding: 0;
    border: 0;
  }

  details.zt-meta-section:not(.zt-meta-first) {
    border-top: 1px solid var(--border);
  }

  details.zt-meta-section > summary {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 9px 12px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--text-strong);
    background: transparent;
    transition: background-color 140ms ease;
  }

  details.zt-meta-section > summary::before {
    color: var(--muted);
  }

  details.zt-meta-section > summary:hover {
    background: var(--surface-hover);
  }

  details.zt-meta-section[open] > summary {
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }

  details.zt-meta-section > summary:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: -2px;
  }

  .side-col .tab-pane {
    padding: 6px 12px 10px;
    background: var(--bg);
  }

  .side-col table {
    table-layout: fixed;
    font-size: 12.5px;
    line-height: 1.55;
  }

  .side-col tr + tr th,
  .side-col tr + tr td {
    border-top: 1px solid rgba(55, 53, 47, 0.06);
  }

  .side-col th {
    width: 7.5em;
    padding: 5px 10px 5px 0;
    color: var(--muted);
    font-weight: 500;
    white-space: nowrap;
  }

  .side-col td {
    padding: 5px 0;
    color: var(--text-strong);
    font-variant-numeric: tabular-nums;
  }

  .side-col ul,
  .side-col ol {
    margin: 0;
    padding-left: 16px;
  }

  .side-col .list-unstyled {
    list-style: none;
    padding-left: 0;
  }

  /* Safe interactive links */
  a[data-safe-href] {
    color: var(--accent);
    text-decoration: underline;
    text-decoration-color: rgba(29, 112, 196, 0.36);
    text-underline-offset: 2px;
    text-decoration-thickness: 1px;
    border-radius: 2px;
    cursor: pointer;
    transition: color 120ms ease, text-decoration-color 120ms ease, background-color 120ms ease;
  }

  a[data-safe-href]:hover {
    color: var(--accent-hover);
    text-decoration-color: currentColor;
  }

  a[data-safe-href]:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: 2px;
    background: var(--accent-soft);
  }

  @media (max-width: 480px) {
    body { padding: 12px 14px 24px }
    #mainContent { gap: 16px }
    .main-col .detail + .detail { margin-top: 18px; padding-top: 14px }
    .side-col th { width: 6.2em; white-space: normal }
    .side-col .tab-pane { padding: 6px 10px 8px }
    details.zt-meta-section > summary { padding: 8px 10px }
  }

  @media (prefers-reduced-motion: no-preference) {
    details::details-content {
      transition: block-size 180ms ease, content-visibility 180ms ease;
      transition-behavior: allow-discrete;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: 0.01ms !important }
  }
`

export function zentaoPreviewLink(raw: string, page: string, session: URLSearchParams) {
  if (!raw || raw.startsWith('#') || !URL.canParse(raw, page)) return null
  const url = new URL(raw, page)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null
  for (const key of session.keys()) url.searchParams.delete(key)
  return url
}

export function zentaoImageUrl(raw: string, page: string) {
  if (!URL.canParse(raw, page)) return null
  const url = new URL(raw, page)
  const root = new URL('.', page).href
  const path = url.origin + url.pathname
  // Never attach the authenticated session to arbitrary URLs found in rich text.
  if (!path.startsWith(root) || !/^file-read-\d+\.(?:png|jpe?g|gif|webp|bmp|avif|html)$/i.test(path.slice(root.length))) return null
  return path
}

export class ZentaoSessionExpired extends Error {}

export async function buildZentaoPreview(
  html: string,
  page: string,
  session: URLSearchParams,
  loadImage: (url: string) => Promise<string>,
  signal?: AbortSignal,
) {
  // Template contents stay inert, including external resource requests.
  const template = document.createElement('template')
  template.innerHTML = html
  const main = template.content.querySelector<HTMLElement>('div#mainContent')
  if (!main && template.content.querySelector('#loginPanel form')) {
    throw new ZentaoSessionExpired('禅道登录已失效，请重试')
  }
  if (!main) throw new Error('未找到禅道详情内容，请检查登录状态和访问权限')
  main.querySelectorAll('script, style, form, button, iframe, object, svg, math, template, .main-actions, .right-icon, .btn, [target="hiddenwin"]').forEach(node => node.remove())

  // Capture tab labels before sanitization removes IDs and fragment links.
  const sections = new Map<Element, string>()
  for (const tab of main.querySelectorAll('.nav-tabs a[href^="#"]')) {
    const pane = template.content.getElementById(tab.getAttribute('href')!.slice(1))
    if (pane?.matches('.tab-pane') && main.contains(pane)) {
      sections.set(pane, tab.textContent.trim())
    }
  }
  main.querySelectorAll('.nav-tabs').forEach(node => node.remove())

  const images = new Map<string, Promise<string>>()
  const pending: Promise<void>[] = []
  for (const node of [main, ...main.querySelectorAll('*')]) {
    if (!node.matches('div,span,p,br,hr,h1,h2,h3,h4,h5,h6,ul,ol,li,dl,dt,dd,table,thead,tbody,tfoot,tr,th,td,pre,code,blockquote,strong,b,em,i,u,s,del,ins,sub,sup,a,img')) {
      node.replaceWith(...node.childNodes)
      continue
    }
    const href = node.getAttribute('href')
    const src = node.getAttribute('src')
    for (const name of node.getAttributeNames()) {
      if (!['class', 'alt', 'title', 'colspan', 'rowspan'].includes(name)) node.removeAttribute(name)
    }
    if (node.localName === 'a' && href) {
      const link = zentaoPreviewLink(href, page, session)
      if (link) {
        node.setAttribute('data-safe-href', link.href)
        node.setAttribute('role', 'link')
        node.setAttribute('tabindex', '0')
      }
    }
    if (node.localName === 'img') {
      const url = src && zentaoImageUrl(src, page)
      const fallback = () => node.replaceWith(node.getAttribute('alt') || '［图片请在禅道中查看］')
      if (!url) {
        fallback()
        continue
      }
      if (!images.has(url)) images.set(url, loadImage(url))
      pending.push(images.get(url)!.then(data => node.setAttribute('src', data), fallback))
    }
  }
  await Promise.all(pending)
  signal?.throwIfAborted()
  for (const changes of main.querySelectorAll('.history-changes')) {
    sections.set(changes, '变更详情')
  }
  for (const [content, label] of sections) {
    const details = main.ownerDocument.createElement('details')
    details.className = content.matches('.history-changes') ? 'zt-changes' : 'zt-meta-section'
    const summary = main.ownerDocument.createElement('summary')
    summary.textContent = label
    content.replaceWith(details)
    details.append(summary, content)
  }
  main.querySelector('.zt-meta-section')?.classList.add('zt-meta-first')
  for (const table of main.querySelectorAll('.main-col table')) {
    if (table.parentElement?.closest('table')) continue
    const wrapper = main.ownerDocument.createElement('div')
    wrapper.className = 'zt-table-scroll'
    table.replaceWith(wrapper)
    wrapper.append(table)
  }
  main.id = 'mainContent'
  const csp = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><style>${previewStyles}</style></head><body>${main.outerHTML}</body></html>`
}
