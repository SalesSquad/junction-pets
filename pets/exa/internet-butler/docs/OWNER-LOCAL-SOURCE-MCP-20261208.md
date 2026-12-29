# Optional owner-local source MCP audit

The existing stdio MCP server exposes two additional, read-only tools when
explicitly started with `--local-source-audit`. The default eight read-only
tools remain unchanged. Both call the existing owner-local source audit
and replay implementation directly. The caller supplies exact document bytes,
source pins and chosen literal spans; this is not automatic semantic extraction,
filesystem access, external lookup, live web crawling, model training or
publisher authentication. It does not write Notes or authorize publication.

`node --experimental-strip-types scripts/butler-mcp.mjs --local-source-audit`

Use `butler_local_source_audit` with `{input}` and
`butler_local_source_replay` with `{input,audit}`. The existing MCP 4 MiB
frame/result boundary still applies. The independent source audit's limits,
literal conflict and unknown behavior, and review holds remain unchanged.
Actual native ChatGPT plugin installation is a separate, unqualified route.
