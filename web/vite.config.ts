import { cpSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { marked } from "marked";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;
const cesium = join(root, "node_modules/@cesium/engine/Build");
const models = resolve(root, "../docs/models");

/** One model page as HTML. Headings get ids, so that a value on screen can link to its section. */
function modelPage(name: string): string {
  const text = readFileSync(join(models, name), "utf8");
  const title = text.match(/^# (.*)$/m)?.[1] ?? name;
  const body = (marked.parse(text, { async: false }) as string)
    .replace(/<h([1-4])>(.*?)<\/h\1>/g, (_, level: string, heading: string) => {
      const id = heading
        .replace(/<[^>]*>/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9 -]/g, "")
        .replace(/ /g, "-");
      return `<h${level} id="${id}">${heading}</h${level}>`;
    })
    .replace(/href="([a-z-]+)\.md/g, 'href="$1.html');
  const style = readFileSync(join(root, "model-page.css"), "utf8");
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · qhawaq</title><style>${style}</style>
<main><p><a href="../">Back to the globe</a></p>${body}</main></html>`;
}

/** Serves docs/models/*.md as pages under models/, in development and in the build. */
function modelPages(): Plugin {
  return {
    name: "model-pages",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = request.url?.match(/^\/models\/([a-z-]+)\.html/)?.[1];
        if (!name) return next();
        response.setHeader("Content-Type", "text/html; charset=utf-8");
        response.end(modelPage(`${name}.md`));
      });
    },
    generateBundle() {
      for (const file of readdirSync(models)) {
        const fileName = `models/${file.replace(".md", ".html")}`;
        this.emitFile({ type: "asset", fileName, source: modelPage(file) });
      }
    },
  };
}

/** CesiumJS loads its workers and its low-resolution Earth by address, so they are copied as files. */
function cesiumFiles(): Plugin {
  return {
    name: "cesium-files",
    configureServer(server) {
      server.middlewares.use("/cesium", (request, response, next) => {
        const path = resolve(cesium, `.${(request.url ?? "/").split("?")[0]}`);
        if (!path.startsWith(cesium)) return next();
        try {
          const data = readFileSync(path);
          if (path.endsWith(".js")) response.setHeader("Content-Type", "text/javascript");
          response.end(data);
        } catch {
          next();
        }
      });
    },
    writeBundle(options) {
      for (const folder of ["Workers", "ThirdParty", "Assets"]) {
        cpSync(join(cesium, folder), join(options.dir!, "cesium", folder), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  root,
  base: "./",
  define: { CESIUM_BASE_URL: JSON.stringify("./cesium/") },
  plugins: [modelPages(), cesiumFiles()],
  // The engine's WebAssembly lies beside web/, not in it.
  server: { port: 4391, strictPort: true, fs: { allow: [resolve(root, "..")] } },
  preview: { port: 4391, strictPort: true },
  build: { target: "es2023", chunkSizeWarningLimit: 6000 },
});
