<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Rolling Product

Browser-only planning tool for OLA Global: a zoomable timeline of container orders (China → France), their payments, stock and sales, with the cash balance plotted over time. It shows when to order containers so stock never runs out and how each month's net cash flow compares to a target.

## Stack
Next.js 16.4 (App Router) · React 19.3 · TypeScript · Tailwind CSS 4 · d3-scale/d3-time · IndexedDB (`idb`) · Vitest.
Scripts: `npm run dev` · `npm run build` · `npm run lint` · `npm test`.

## Hard rules
- Dark theme only. No light mode, no `dark:` variants.
- No backend. All data lives in IndexedDB on the client. No API routes, no server actions.
- The simulation engine (`lib/engine/`) is pure TypeScript: no React, no DOM, no storage. Every rule in `docs/domain-model.md` has a Vitest test.
- The decisions marked **Decided** in the docs override the original brief. Don't change them back without asking.
- Before writing Next.js code, read the guide that applies in `node_modules/next/dist/docs/`.

## Docs
- `docs/domain-model.md`: entities, fields, defaults, simulation and auto-plan rules. **Read this before touching the engine.**
- `docs/timeline-ui.md`: timeline layout, zoom/pan, markers, dragging, selection form, toolbar.
- `docs/architecture.md`: folder layout, state, storage, scenarios, import/export, testing.
- `docs/sprints.md`: build order, sprint scopes and done criteria, open questions.
