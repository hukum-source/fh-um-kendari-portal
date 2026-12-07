// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";

function devSsrWarmup(): Plugin {
  return {
    name: "fh-dev-ssr-warmup",
    apply: "serve",
    enforce: "post",
    async configureServer(server) {
      if (server.config.mode === "test" || server.config.server.middlewareMode) {
        return;
      }
      const ssrEnv = server.environments.ssr as
        { runner?: { import: (id: string) => Promise<unknown> } } | undefined;
      if (!ssrEnv?.runner) return;
      try {
        await Promise.all([
          ssrEnv.runner.import("virtual:tanstack-start-server-entry"),
          ssrEnv.runner.import("@tanstack/react-start/server-entry"),
          ssrEnv.runner.import("#tanstack-start-entry"),
          ssrEnv.runner.import("#tanstack-router-entry"),
        ]);
      } catch {
        // Non-fatal: SSR middleware will still load on demand if warmup fails.
      }
    },
  };
}

export default defineConfig({
  plugins: [devSsrWarmup()],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  nitro: {
    preset: "node-server",
  },
  vite: {
    optimizeDeps: {
      include: [
        "@supabase/supabase-js",
        "@tanstack/react-query",
        "clsx",
        "lucide-react",
        "tailwind-merge",
      ],
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
  },
});
