# Engineering notes

## Checks
Run from the project root (`pnpm check` runs all three):

| Command | What it checks |
|---|---|
| `npx tsc --noEmit -p .` | Types, with `noUnusedLocals` |
| `npx eslint .` | Next core web vitals, TypeScript, all jsx-a11y recommended rules |
| `npx vitest run` | Unit tests in `tests/unit`: email rendering and escaping, recipient rules, admin rules, campaign/provider rules, plans, upload and HTML safety |


## Known tech debt
- **ESLint**: no warnings. The React Compiler rules (`react-hooks/set-state-in-effect`, `react-hooks/purity`) stay on as warnings so new debt shows up. Reset or re-seed local state when an input changes with `useOnChange` (`lib/use-on-change.ts`), not an effect. Derive "loading" from which request has settled (see `useLoad`), read the clock with `useNow`, and read browser stores with `useSyncExternalStore`. Errors are never suppressed without an inline reason.
- **Content-Security-Policy**: pages set `frame-ancestors 'none'` where framing matters, plus nosniff, HSTS, a referrer policy and a permissions policy. A full script CSP needs nonces for the theme boot script and JSON-LD; add it with middleware-issued nonces.
- **Marketing JavaScript**: about 250 KB gzipped on first load, mostly React DOM, the Next runtime and the shared Radix chunk the interactive previews use. Making the static marketing sections server components would cut the Radix share.

## Conventions
- Tabs used as a view switch render no `TabsContent`; `TabsTrigger` drops the dangling `aria-controls` itself. Name every `TabsList` with `aria-label`.
- A sideways-scrolling area uses `ScrollRegion`, which becomes a focusable, labelled region only while it overflows.
- Accessible names include the visible text (WCAG 2.5.3): add context with visually hidden text, not an `aria-label` that replaces the visible label.
