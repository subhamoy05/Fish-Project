import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("../src/components/errors/recovery-policy.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
});
const { errorKind, canRetryAutomatically } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

test("classifies only recognizable network and server errors", () => {
  assert.equal(errorKind(new TypeError("Failed to fetch")), "network");
  assert.equal(errorKind({ name: "NetworkError" }), "network");
  assert.equal(
    errorKind({ status: 503, message: "Failed to fetch" }),
    "server",
  );
  assert.equal(
    errorKind(new Error("Cannot read properties of undefined")),
    "application",
  );
  assert.equal(errorKind(null), "application");
  assert.equal(
    errorKind(new Error("An unexpected server error occurred")),
    "application",
  );
});

test("automatic recovery excludes transaction routes", () => {
  for (const path of [
    "/checkout",
    "/checkout/payment",
    "/orders",
    "/order/123",
    "/cart",
    "/payment",
  ]) {
    assert.equal(canRetryAutomatically(path), false, path);
  }
  for (const path of ["/", "/shop", "/product/123"]) {
    assert.equal(canRetryAutomatically(path), true, path);
  }
});
