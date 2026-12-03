import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "dist-lambda");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "ui"), { recursive: true });

await build({
  entryPoints: [path.join(root, "src", "lambda.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: path.join(outDir, "index.cjs"),
  external: [],
});

fs.copyFileSync(path.join(root, "src", "ui", "console.css"), path.join(outDir, "ui", "console.css"));
fs.copyFileSync(path.join(root, "src", "ui", "console.js"), path.join(outDir, "ui", "console.js"));
fs.copyFileSync(path.join(root, "src", "ui", "passkey.js"), path.join(outDir, "ui", "passkey.js"));

console.log(`Built Lambda bundle at ${outDir}/index.cjs`);
