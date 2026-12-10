# Shared UI

The shadcn CLI 4.24.1 imported the Radix Vega registry components from the web workspace. The `components.json` in each workspace routes shared components to `packages/ui/src/components/atoms`.

```sh
cd apps/web
pnpm dlx shadcn@4.24.1 add button badge input textarea native-select dialog tabs card checkbox switch slider tooltip separator
```

Adapt registry imports to the package's named exports, forwarded refs, local CVA styles, and semantic theme tokens. `Panel` uses Card with caller-defined layout. `Select` uses a native select with its existing props and ref. Dialog content restores focus to a connected opener when opened outside a Radix trigger.
