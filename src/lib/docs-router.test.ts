import { once } from "node:events";
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { docsRouter } from "./docs-router";
import { documents } from "./openapi";

test("API reference is opt-in and covers UI, specifications and local assets with the same guards", async (t) => {
  const old = { ...process.env };
  const app = express();
  app.use(
    "/api/docs",
    docsRouter((req, res, next) => {
      if (!req.headers.authorization) return res.sendStatus(401);
      if (req.headers.authorization !== "test-admin")
        return res.sendStatus(403);
      next();
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    for (const key of ["API_DOCS_ENABLED", "NODE_ENV"]) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  });
  const request = (path: string, authorization = "test-admin") =>
    fetch(
      "http://127.0.0.1:" +
        (server.address() as AddressInfo).port +
        "/api/docs/" +
        path,
      { headers: { authorization } },
    );
  delete process.env.API_DOCS_ENABLED;
  assert.equal((await request("hris")).status, 404);
  process.env.API_DOCS_ENABLED = "true";
  process.env.NODE_ENV = "production";
  for (const path of [
    "hris",
    "portal",
    "keuangan",
    "hris/openapi.json",
    "swagger-ui.css",
    "swagger-ui-bundle.js",
  ]) {
    assert.equal((await request(path, "")).status, 401);
    assert.equal((await request(path, "test-staff")).status, 403);
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    await response.arrayBuffer();
  }
  assert.equal((await request("tahfidz")).status, 404);
  assert.match(
    await (await request("hris")).text(),
    /supportedSubmitMethods:\[\]/,
  );
  process.env.NODE_ENV = "development";
  assert.match(
    await (await request("hris")).text(),
    /supportedSubmitMethods:\['get'/,
  );
  for (const [name, doc] of Object.entries(documents)) {
    const response = await request(name + "/openapi.json");
    const spec = await response.json();
    assert.equal(spec.openapi, "3.1.0");
    assert.deepEqual(Object.keys(spec.paths), Object.keys(doc().paths));
    assert.equal(Boolean(spec.paths["/api/attendances"]), name === "hris");
    assert.equal(
      Boolean(spec.paths["/api/finance/trend"]),
      name === "keuangan",
    );
    assert.equal(
      Boolean(spec.paths["/api/portal/family-profile"]),
      name === "portal",
    );
  }
});
