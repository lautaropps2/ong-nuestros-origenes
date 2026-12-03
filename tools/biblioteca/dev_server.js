// Prueba local de pedidos y donaciones SIN tocar GitHub ni Vercel.
// Uso:  node tools/biblioteca/dev_server.js      → http://127.0.0.1:8765
//
// - Sirve el sitio (con direcciones limpias, como Vercel) y las funciones api/pedidos.js y api/donaciones.js.
// - Simula la API de GitHub en memoria (repositorio privado de pedidos y donaciones + permisos del panel).
// - En /admin/pedidos, el token "admin-test" entra como administrador (se guarda solo en sessionStorage):
//     sessionStorage.setItem("pedidos-token", "admin-test")
// - En /admin/donaciones, la contraseña de prueba es "clave-prueba".
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const PORT = +process.env.PORT || 8765;
const GH_PORT = PORT + 25;

/* ---------- GitHub simulado ---------- */
// blobs: sha → Buffer · trees: sha → Map(ruta → sha del blob) · commits: sha → { tree, parent }
const repo = { head: null, commits: {}, trees: {}, blobs: {} };
const sha = () => crypto.randomBytes(20).toString("hex");
function nuevoBlob(buf) { const s = sha(); repo.blobs[s] = buf; return s; }
function nuevoCommit(tree, parent, message) { const c = sha(); repo.commits[c] = { sha: c, tree, parent, message }; return c; }
// El repositorio privado real ya tiene un primer commit (README).
(function () {
  const t = sha();
  repo.trees[t] = new Map([["README.md", nuevoBlob(Buffer.from("# ong-pedidos\n"))]]);
  repo.head = nuevoCommit(t, null, "Initial commit");
})();

function ghServer() {
  return http.createServer((req, res) => {
    const partes = [];
    req.on("data", (c) => partes.push(c));
    req.on("end", () => {
      const body = Buffer.concat(partes).toString("utf8");
      const u = new URL(req.url, "http://x");
      const auth = (req.headers.authorization || "").replace(/^Bearer\s+/, "");
      const send = (st, data, raw) => { res.writeHead(st, { "Content-Type": raw ? "text/plain" : "application/json" }); res.end(raw ? data : JSON.stringify(data)); };
      const j = body ? JSON.parse(body) : {};
      // Permisos del panel de pedidos (token del usuario)
      if (req.method === "GET" && u.pathname === "/repos/lautaropps2/ong-nuestros-origenes") {
        if (auth === "admin-test") return send(200, { permissions: { admin: false, push: true, pull: true } });
        if (auth === "lector-test") return send(200, { permissions: { admin: false, push: false, pull: true } });
        return send(401, { message: "Bad credentials" });
      }
      if (req.method === "GET" && u.pathname === "/user") return auth === "admin-test" ? send(200, { login: "panel-prueba" }) : send(401, {});
      // Repositorio privado de pedidos y donaciones (token del servidor)
      if (auth !== "token-servidor") return send(401, { message: "Bad credentials" });
      const base = "/repos/lautaropps2/ong-pedidos";
      const p = u.pathname;
      if (req.method === "GET" && p === base + "/git/ref/heads/main") return repo.head ? send(200, { object: { sha: repo.head } }) : send(409, { message: "Git Repository is empty." });
      if (req.method === "GET" && p.startsWith(base + "/git/commits/")) {
        const c = repo.commits[p.split("/").pop()];
        return c ? send(200, { sha: c.sha, tree: { sha: c.tree } }) : send(404, {});
      }
      if (req.method === "GET" && p.startsWith(base + "/git/trees/")) {
        const t = repo.trees[p.split("/").pop()];
        if (!t) return send(404, {});
        const top = new Map();
        for (const ruta of t.keys()) { const [a, ...r] = ruta.split("/"); top.set(a, r.length ? "tree" : "blob"); }
        return send(200, { tree: [...top].map(([path, type]) => ({ path, type })) });
      }
      if (req.method === "GET" && p.startsWith(base + "/contents/")) {
        const ruta = decodeURIComponent(p.slice((base + "/contents/").length));
        const c = repo.commits[u.searchParams.get("ref")];
        const t = c && repo.trees[c.tree];
        const b = t && t.get(ruta);
        return b ? send(200, repo.blobs[b].toString("utf8"), true) : send(404, { message: "Not Found" });
      }
      if (req.method === "PUT" && p.startsWith(base + "/contents/")) {
        if (repo.head) return send(422, { message: "sha required" });
        const ruta = decodeURIComponent(p.slice((base + "/contents/").length));
        const tree = sha();
        repo.trees[tree] = new Map([[ruta, nuevoBlob(Buffer.from(j.content, "base64"))]]);
        repo.head = nuevoCommit(tree, null, j.message);
        return send(201, { commit: { sha: repo.head } });
      }
      if (req.method === "POST" && p === base + "/git/blobs") {
        const buf = Buffer.from(j.content, j.encoding === "base64" ? "base64" : "utf8");
        return send(201, { sha: nuevoBlob(buf) });
      }
      if (req.method === "GET" && p.startsWith(base + "/git/blobs/")) {
        const b = repo.blobs[p.split("/").pop()];
        return b ? send(200, { content: b.toString("base64"), encoding: "base64", size: b.length }) : send(404, { message: "Not Found" });
      }
      if (req.method === "POST" && p === base + "/git/trees") {
        const t = new Map(j.base_tree && repo.trees[j.base_tree] ? repo.trees[j.base_tree] : []);
        for (const e of j.tree) {
          if (e.sha && !repo.blobs[e.sha]) return send(422, { message: "Invalid tree info" });
          t.set(e.path, e.sha || nuevoBlob(Buffer.from(e.content, "utf8")));
        }
        const s = sha(); repo.trees[s] = t; return send(201, { sha: s });
      }
      if (req.method === "POST" && p === base + "/git/commits") {
        const c = nuevoCommit(j.tree, j.parents[0], j.message);
        console.log("  commit:", j.message);
        return send(201, { sha: c });
      }
      if (req.method === "PATCH" && p === base + "/git/refs/heads/main") {
        const c = repo.commits[j.sha];
        if (!c || c.parent !== repo.head) return send(422, { message: "Update is not a fast forward" });
        repo.head = j.sha; return send(200, { object: { sha: j.sha } });
      }
      send(404, { message: "Not Found (simulado)" });
    });
  });
}

/* ---------- sitio + funciones ---------- */
process.env.PEDIDOS_TOKEN = "token-servidor";
process.env.GITHUB_API = `http://127.0.0.1:${GH_PORT}`;
process.env.SITIO_URL = `http://127.0.0.1:${PORT}`;
if (!process.env.DONACIONES_CLAVE) process.env.DONACIONES_CLAVE = "clave-prueba";
const funciones = {
  "/api/pedidos": require(path.join(ROOT, "api", "pedidos.js")),
  "/api/donaciones": require(path.join(ROOT, "api", "donaciones.js")),
};
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".yml": "text/yaml", ".txt": "text/plain", ".xml": "application/xml", ".mp4": "video/mp4" };

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (funciones[u.pathname]) return funciones[u.pathname](req, res);
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith("/")) p += "index.html";
  let f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html";
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("404"); }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(f).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
}).listen(PORT, "127.0.0.1", () => console.log(`Sitio de prueba: http://127.0.0.1:${PORT}  (pedidos y donaciones en memoria)`));
ghServer().listen(GH_PORT, "127.0.0.1");
