import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// On some Windows machines an Application Control policy blocks Next's native SWC `.node` binary.
// If the optional `@next/swc-wasm-nodejs` package is installed we point Next at it so `next build` / `next dev`
// still work (slower transforms, same output). On normal machines the native binary loads and this is a no-op.
function nativeSwcWorks() {
  const require = createRequire(import.meta.url);
  const platform = process.platform;
  const arch = process.arch;
  const candidates = [];
  if (platform === "win32" && arch === "x64") candidates.push("@next/swc-win32-x64-msvc");
  if (platform === "linux" && arch === "x64") candidates.push("@next/swc-linux-x64-gnu", "@next/swc-linux-x64-musl");
  if (platform === "darwin" && arch === "arm64") candidates.push("@next/swc-darwin-arm64");
  if (platform === "darwin" && arch === "x64") candidates.push("@next/swc-darwin-x64");
  if (candidates.length === 0) return true;
  for (const candidate of candidates) {
    try {
      require(candidate);
      return true;
    } catch {
      // try the next candidate / fall through to the wasm fallback
    }
  }
  return false;
}

const wasmSwcDir = path.join(process.cwd(), "node_modules", "@next", "swc-wasm-nodejs");
if (!process.env.NEXT_TEST_WASM_DIR && existsSync(path.join(wasmSwcDir, "wasm.js")) && !nativeSwcWorks()) {
  process.env.NEXT_TEST_WASM_DIR = wasmSwcDir;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Same-origin API proxy: keeps browser calls on `/api/v1` so a single share tunnel
  // (Cloudflare quick tunnel / localtunnel) only needs to expose port 3000.
  async rewrites() {
    const backendUrl = (process.env.BACKEND_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
