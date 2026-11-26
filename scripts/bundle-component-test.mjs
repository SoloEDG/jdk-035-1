/**
 * 用 esbuild + vue3 插件打包组件测试，在 jsdom 中挂载真实组件树。
 */
import { build } from "esbuild";
import vuePlugin from "esbuild-plugin-vue3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [path.join(root, "scripts/verify-component.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: path.join(root, "node_modules/.cache/verify-component.cjs"),
  alias: { "@": path.join(root, "src") },
  format: "cjs",
  external: ["jsdom", "node:*", "path", "url", "fs", "module"],
  plugins: [vuePlugin()],
  logLevel: "warning"
});
console.log("bundled");
