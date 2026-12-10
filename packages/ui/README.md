# Shared UI

The shadcn CLI 4.24.1 imported the Radix Vega registry components from the web workspace. The `components.json` in each workspace routes shared components to `packages/ui/src/components/atoms`.

```sh
cd apps/web
pnpm dlx shadcn@4.24.1 add button badge input textarea native-select dialog tabs card checkbox switch slider tooltip separator
```

Adapt registry imports to the package's named exports, forwarded refs, local CVA styles, and semantic theme tokens. `Panel` uses Card with caller-defined layout. `Select` uses a native select with its existing props and ref. Dialog content restores focus to a connected opener when opened outside a Radix trigger.


`Heading` owns app-wide heading typography. The default section variant includes
its top border and padding; do not add a separator or parent border. Use `actions`,
`badge`, `eyebrow` and `description` for header content. Page titles use
`as="h1" variant="page"`; card titles use `variant="plain"`. Set `as` for the
semantic level and `size` only for compact contexts. Its ref and ID target the
heading element. `DialogTitle` composes the plain variant and retains Radix naming.
