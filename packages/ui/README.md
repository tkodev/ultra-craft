# Shared UI

The shadcn CLI 4.24.1 imported the Radix Vega registry components from the web workspace. The `components.json` in each workspace routes shared components to `packages/ui/src/components/atoms`.

```sh
cd apps/web
pnpm dlx shadcn@4.24.1 add button badge input textarea native-select dialog tabs card checkbox switch slider tooltip separator
```

Adapt registry imports to the package's named exports, forwarded refs, local CVA
styles, and semantic theme tokens. `Select` uses a native select with its existing
props and ref. Dialog content restores focus to a connected opener when opened
outside a Radix trigger.

## Cards

- `Card` supplies the surface and outline. Use `asChild` for a semantic `section`,
  `article`, or `aside`.
- `CardHeader` supplies the heading, inset, and divider. Its minimum height
  accommodates one row of action buttons, and its content is vertically centered.
  Pass `actions`, `badge`, `subtitle`, or `description` when needed. The ref and ID
  target the heading.
- `CardContent` supplies the body inset. Use `inset={false}` for edge-to-edge
  content such as a canvas. Use `asChild` to apply the inset to an existing form,
  list, or figure.
- `CardFooter` supplies the inset and top divider for a separate footer.

Use `Heading` for standalone titles and sections. Page titles use
`as="h1" variant="page"`. The default section variant owns its top divider.
Set `as` for the semantic level and `size` for compact headings. `DialogTitle`
uses the plain variant and retains Radix naming.
