// Production bundler: bundles + minifies our TypeScript source into a single
// dist/extension.js. `vscode` is provided by the host. chokidar is bundled in,
// so the package ships no node_modules at all (`vsce package --no-dependencies`);
// esbuild keeps the lazy `require("chokidar")` lazy, so it still isn't loaded
// during activation. `fsevents` is macOS-only, optional, and already inside a
// try/catch in chokidar — left external so the bundle stays cross-platform.
const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

esbuild
  .build({
    entryPoints: { extension: "src/extension.ts", "review-mcp": "src/review/mcpServer.ts" },
    bundle: true,
    minify: true,
    platform: "node",
    format: "cjs",
    target: "node18",
    outdir: "dist",
    external: ["vscode", "fsevents"],
    legalComments: "none",
    sourcemap: false,
  })
  .then(() => {
    const notices = ["# Third-party notices", "", "The extension bundles the following open-source dependencies.", ""];
    for (const name of ["chokidar", "readdirp", "yaml", "jszip", "pako", "lie", "immediate", "readable-stream", "core-util-is", "inherits", "isarray", "process-nextick-args", "safe-buffer", "string_decoder", "setimmediate", "util-deprecate"]) {
      const directory = path.join(__dirname, "node_modules", name);
      const manifest = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
      const licenseName = fs.readdirSync(directory).find((file) => /^(?:LICENSE|LICENCE)(?:[.-]MIT)?(?:\.txt|\.md|\.markdown)?$/i.test(file));
      if (!licenseName && name !== "isarray") throw new Error(`Missing license text for ${name}`);
      const license = fs.readFileSync(path.join(directory, licenseName || "README.md"), "utf8");
      notices.push(`## ${name} ${manifest.version}`, "", license.trim(), "");
    }
    fs.writeFileSync("dist/THIRD_PARTY_NOTICES.md", notices.join("\n"));
    console.log("bundled -> dist/extension.js (with third-party notices)");
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
