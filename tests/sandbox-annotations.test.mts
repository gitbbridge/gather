import assert from "node:assert/strict";
import test from "node:test";
import {
  annotationTitle,
  moduleForPath,
  sandboxAnnotationSchema,
  sanitizeElementText,
} from "../lib/sandbox-annotations.ts";

test("maps application paths to review modules", () => {
  assert.equal(moduleForPath("/messages"), "Messages");
  assert.equal(moduleForPath("/admin/email-marketing"), "Email Marketing");
  assert.equal(moduleForPath("/unknown"), "Gather Application");
});

test("normalizes captured labels and titles", () => {
  assert.equal(sanitizeElementText("  Send\n  announcement  "), "Send announcement");
  assert.equal(annotationTitle("Messages", "Send announcement"), "Messages: Send announcement");
});

test("validates safe annotation metadata", () => {
  const result = sandboxAnnotationSchema.safeParse({
    selectedElementLabel: "Send announcement",
    selectedElementTag: "button",
    selectedElementSelector: "main > button:nth-of-type(1)",
    selectedElementText: "Send announcement",
    module: "Messages",
    auctionId: "auction-test",
    viewportWidth: 1440,
    viewportHeight: 900,
    elementBounds: { x: 100, y: 200, width: 160, height: 44 },
    userAgent: "Test browser",
    language: "en-US",
  });
  assert.equal(result.success, true);
});
