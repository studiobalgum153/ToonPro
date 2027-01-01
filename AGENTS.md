<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project architecture
- Keep the TanStack Start web entry in src/routes/index.tsx; lazy-load src/webtoon behind ClientOnly because the drawing workspace owns browser canvases.
- Electron stays in electron/ with its own package.json, preload IPC bridge and the shared Python engine in python/; the web app and desktop shell share http://localhost:8080 in development.
- Store manuscript metadata and layer images together in IndexedDB transactions, never automatically upload them; offline-first ownership is the project's requirement.
- Layer order is bottom-to-top in the model and top-to-bottom in the tree UI; rendering and PSD export must follow the model.
- Offline support uses vite-plugin-pwa (generateSW) and src/pwa.ts is the only service-worker registrar; it never registers in dev, iframes or Lovable previews, so previews cannot serve stale code.

- Web and Electron reuse electron/control-room.html; the web password unlock is UI-only and all control-room data remains protected by administrator authentication and RLS.
