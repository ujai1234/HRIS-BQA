import { Router, type RequestHandler } from "express";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { documents } from "./openapi";

// Resolve assets from the deployed package, including the bundled CJS build.
const resolveAsset = createRequire(resolve("package.json")).resolve;
const assets = ["swagger-ui.css", "swagger-ui-bundle.js"];

export function docsRouter(...admin: RequestHandler[]) {
  if (!admin.length)
    throw new Error("Administrator guard required for API docs");
  const router = Router();
  router.use((_req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    if (process.env.API_DOCS_ENABLED !== "true") return res.sendStatus(404);
    const source = _req.get("sec-fetch-site");
    if (
      source &&
      source !== "same-origin" &&
      source !== "none" &&
      _req.get("sec-fetch-mode") !== "navigate"
    ) {
      return res.sendStatus(403);
    }
    next();
  });

  router.use(...admin);
  for (const asset of assets) {
    router.get("/" + asset, (_req, res) => {
      res.sendFile(resolveAsset("swagger-ui-dist/" + asset), {
        cacheControl: false,
      });
    });
  }
  for (const [name, build] of Object.entries(documents)) {
    let json: string | undefined;
    router.get("/" + name + "/openapi.json", (_req, res) => {
      json ??= JSON.stringify(build());
      res.type("application/json").send(json);
    });
    router.get("/" + name, (_req, res) => page(res, name));
  }
  router.use((_req, res) => res.sendStatus(404));
  return router;
}

function page(res: import("express").Response, name: string) {
  const nonce = randomBytes(18).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  res.set(
    "Content-Security-Policy",
    "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; img-src 'self' data:; style-src 'unsafe-inline' blob:; script-src 'nonce-" +
      nonce +
      "' blob:",
  );
  res.type("html").send(`<!doctype html><html lang="id"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,"><title>BQA · API ${name}</title>
<style>body{margin:0;background:#faf9f6;font:16px system-ui;color:#103d35}
header{background:#065f46;color:white;padding:20px 5%;border-bottom:3px solid #d97706}
button{padding:9px 16px;border:none;border-radius:8px;background:#e3f3ec;color:#063e30;cursor:pointer}
#status{margin:24px 5%} .swagger-ui .info{margin:24px 0}</style>
<header>BQA &nbsp; / &nbsp; Dokumentasi API &nbsp; · &nbsp; ${dev ? "Pengembangan" : "Hanya baca"}
<button id="export" hidden>Unduh OpenAPI JSON</button></header>
<p id="status" role="status">Memeriksa akses administrator…</p><main id="swagger"></main>
<script nonce="${nonce}">
(async function () {
  const status = document.getElementById('status');
  const headers = {};

  async function load(path) {
    const response = await fetch('/api/docs/' + path, {headers, cache:'no-store', redirect:'error', mode:'same-origin'});
    if (!response.ok) throw new Error(String(response.status));
    return response;
  }
  try {
    const spec = await (await load('${name}/openapi.json')).json();
    const [css, js] = await Promise.all(['swagger-ui.css','swagger-ui-bundle.js'].map(async path =>
      URL.createObjectURL(await (await load(path)).blob())));
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = css;
    document.head.append(style);
    await new Promise((ok, fail) => {
      const script = document.createElement('script');
      script.onload = ok;
      script.onerror = fail;
      script.src = js;
      document.head.append(script);
    });
    const download = document.getElementById('export');
    download.hidden = false;
    download.onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(spec,null,2)], {type:'application/json'}));
      a.download = 'bqa-${name}.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href),1000);
    };
    SwaggerUIBundle({ spec, dom_id:'#swagger', validatorUrl:null, queryConfigEnabled:false,
      requestInterceptor: request => {
        const target = new URL(request.url, location.origin);
        if (target.origin !== location.origin || !target.pathname.startsWith('/api/') ||
            ['/api/whatsapp/', '/api/backup/', '/api/integrations/', '/api/payroll/status'].some(p => target.pathname.startsWith(p))) {
          throw new Error('Operasi ini tidak dapat dijalankan melalui Swagger.');
        }
        return request;
      },
      persistAuthorization:false, filter:true, docExpansion:'none', defaultModelsExpandDepth:-1,
      supportedSubmitMethods:${dev ? "['get','post','put','patch','delete']" : "[]"} });
    status.remove();
  } catch (error) {
    status.textContent = ['401','403'].includes(error.message)
      ? 'Masuk sebagai administrator aktif lalu buka kembali alamat ini di tab yang sama.'
      : 'Dokumentasi gagal dimuat. Muat ulang halaman.';
  }
})();
</script></html>`);
}
