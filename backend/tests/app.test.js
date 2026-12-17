import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createApp } from "../src/app.js";
import { errorHandler } from "../src/middleware/errorHandler.js";

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test("GET /api/health returns 200 with service status JSON", async () => {
  const app = createApp();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.service, "stones-backend");
    assert.equal(typeof body.timestamp, "string");
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  });
});

test("unknown route returns 404 JSON error", async () => {
  const app = createApp();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/nonexistent-route`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.ok(body.error);
  });
});

for (const corsOrigin of ["*", "https://a.com, *"]) {
  test(`CORS wildcard (${JSON.stringify(corsOrigin)}) emits * without credentials or origin reflection`, async () => {
    const app = createApp({ corsOrigin });
    await withServer(app, async (baseUrl) => {
      const evilOrigin = "https://evil.example";

      const getRes = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: evilOrigin }
      });
      assert.equal(getRes.status, 200);
      assert.equal(getRes.headers.get("access-control-allow-origin"), "*");
      assert.equal(getRes.headers.get("access-control-allow-credentials"), null);
      assert.notEqual(
        getRes.headers.get("access-control-allow-origin"),
        evilOrigin
      );

      const preflightRes = await fetch(`${baseUrl}/api/health`, {
        method: "OPTIONS",
        headers: {
          Origin: evilOrigin,
          "Access-Control-Request-Method": "GET"
        }
      });
      assert.ok(preflightRes.status >= 200 && preflightRes.status < 300);
      assert.equal(
        preflightRes.headers.get("access-control-allow-origin"),
        "*"
      );
      assert.equal(
        preflightRes.headers.get("access-control-allow-credentials"),
        null
      );
    });
  });
}

test("explicit CORS_ORIGIN allow-list reflects listed origins with credentials and omits unlisted origins cleanly", async () => {
  const app = createApp({
    corsOrigin: "https://app.example.com, https://admin.example.com"
  });

  await withServer(app, async (baseUrl) => {
    for (const allowedOrigin of [
      "https://app.example.com",
      "https://admin.example.com"
    ]) {
      const res = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: allowedOrigin }
      });
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get("access-control-allow-origin"),
        allowedOrigin
      );
      assert.equal(
        res.headers.get("access-control-allow-credentials"),
        "true"
      );
    }

    const unlistedOrigin = "https://unlisted.example.com";
    const rejectedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: unlistedOrigin }
    });
    assert.equal(rejectedRes.status, 200);
    assert.equal(rejectedRes.headers.get("access-control-allow-origin"), null);
    assert.equal(
      rejectedRes.headers.get("access-control-allow-credentials"),
      null
    );

    const rejectedPreflight = await fetch(`${baseUrl}/api/health`, {
      method: "OPTIONS",
      headers: {
        Origin: unlistedOrigin,
        "Access-Control-Request-Method": "POST"
      }
    });
    assert.ok(rejectedPreflight.status < 500);
    assert.equal(
      rejectedPreflight.headers.get("access-control-allow-origin"),
      null
    );
    assert.equal(
      rejectedPreflight.headers.get("access-control-allow-credentials"),
      null
    );
  });
});

test("malformed JSON body returns 400 with JSON error", async () => {
  const app = createApp();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"broken": '
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error);
  });
});

test("oversized JSON payload (>1mb) returns 413 with JSON error", async () => {
  const app = createApp();
  await withServer(app, async (baseUrl) => {
    const oversized = JSON.stringify({ data: "a".repeat(1024 * 1024 + 1024) });
    const res = await fetch(`${baseUrl}/api/health`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: oversized
    });
    assert.equal(res.status, 413);
    const body = await res.json();
    assert.ok(body.error);
  });
});

test("unhandled internal error returns 500 JSON without leaking stack traces", async () => {
  const app = express();
  app.get("/boom", () => {
    throw new Error("Sensitive internal failure details");
  });
  app.use(errorHandler);

  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/boom`);
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.ok(!text.includes("Sensitive internal failure details"));
      assert.ok(!text.includes("app.test.js"));
      assert.ok(!text.includes("at "));
      const body = JSON.parse(text);
      assert.equal(typeof body.error, "string");
      assert.ok(body.error.length > 0);
      assert.equal(body.stack, undefined);
    });
  } finally {
    console.error = originalConsoleError;
  }
});
