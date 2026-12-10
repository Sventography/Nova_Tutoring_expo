// Local bundle only. No Expo root providers, accounts, backend, deployment or build service.
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist", "creative-island");

async function main() {
  const result = await esbuild.build({
    absWorkingDir: root,
    entryPoints: ["prototypes/creative-island/index.tsx"],
    bundle: true, minify: true, write: false, sourcemap: false,
    platform: "browser", format: "iife", target: ["safari16", "chrome110"],
    alias: { "react-native": "react-native-web" },
    resolveExtensions: [".web.tsx", ".web.ts", ".web.jsx", ".web.js", ".tsx", ".ts", ".jsx", ".js", ".json"],
    mainFields: ["browser", "module", "main"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.EXPO_OS": '"web"', "process.env": "{}", __DEV__: "false", global: "globalThis" },
    loader: { ".js": "jsx", ".png": "dataurl", ".jpg": "dataurl", ".ttf": "dataurl" },
    logLevel: "warning",
    metafile: true,
  });
  const forbiddenInputs = Object.keys(result.metafile.inputs).filter((file) =>
    /(?:app\/context\/|AppProviders|supabase\/client|features\/commerce\/)/.test(file));
  if (forbiddenInputs.length) throw new Error("Preview unexpectedly includes production providers: " + forbiddenInputs.join(", "));
  const source = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="dark"><meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'none'; font-src data:; worker-src blob:;"><title>Nova · Creative Island prototype</title><style>html,body,#root{height:100%;width:100%;margin:0;background:#091729}html{overscroll-behavior:none}body{overflow:hidden}#root{display:flex;flex-direction:column}*{box-sizing:border-box}button,input,textarea{font:inherit}canvas{touch-action:none}::-webkit-scrollbar{width:6px;height:6px}::-webkit-scrollbar-thumb{background:#39525c;border-radius:6px}</style></head><body><div id="root"></div><script>${source}</script></body></html>`;
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, "index.html"), html);
  fs.writeFileSync(path.join(output, "bundle-inputs.json"), JSON.stringify(Object.keys(result.metafile.inputs), null, 2));
  console.log("Local prototype: " + path.join(output, "index.html"));
  console.log("Self-contained HTML: " + Math.round(Buffer.byteLength(html) / 1024) + " KiB; network disabled by CSP.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
