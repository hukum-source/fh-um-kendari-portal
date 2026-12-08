// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never override Nitro's preset here: Lovable preview runs on its Worker-compatible Cloudflare
// runtime. In particular, node-server produces a Node server bundle that is incompatible with
// the preview runtime and can cause HTTP 500 responses.
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // Nitro/Vite builds from this entry using the runtime preset supplied by Lovable's config.
    server: { entry: "server" },
  },
  vite: {
    optimizeDeps: {
      include: [
        "@radix-ui/react-checkbox",
        "@radix-ui/react-dialog",
        "@radix-ui/react-dropdown-menu",
        "@radix-ui/react-label",
        "@radix-ui/react-slot",
        "@radix-ui/react-switch",
        "@radix-ui/react-tabs",
        "@supabase/supabase-js",
        "@tanstack/react-query",
        "@tiptap/extension-highlight",
        "@tiptap/extension-image",
        "@tiptap/extension-table",
        "@tiptap/extension-text-align",
        "@tiptap/extension-text-style",
        "@tiptap/extension-youtube",
        "@tiptap/react",
        "@tiptap/starter-kit",
        "class-variance-authority",
        "clsx",
        "docxtemplater",
        "lucide-react",
        "mammoth/mammoth.browser",
        "pdfjs-dist",
        "pizzip",
        "qrcode",
        "recharts",
        "sanitize-html",
        "tailwind-merge",
        "zod",
      ],
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
      warmup: {
        clientFiles: [
          "./src/client.tsx",
          "./src/router.tsx",
          "./src/routes/__root.tsx",
          "./src/routes/index.tsx",
        ],
      },
    },
  },
});
