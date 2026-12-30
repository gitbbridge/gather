import test from "node:test";
import assert from "node:assert/strict";
import { appendCatalogueDrafts, catalogueWarnings, catalogueTemplate, parseCatalogueCsv, reorderCatalogue } from "../lib/catalogue.ts";

test("catalogue order changes preserve each item and reject stale or duplicate IDs", () => {
  const items = [{ id: "one", price: 900, bids: [200] }, { id: "two", price: 700, bids: [] }];
  const result = reorderCatalogue(items, ["two", "one"]);
  assert.equal(result[0], items[1]); assert.equal(result[1], items[0]);
  assert.equal(items[0].id, "one");
  assert.throws(() => reorderCatalogue(items, ["one", "one"]));
  assert.throws(() => reorderCatalogue(items, ["one", "missing"]));
  assert.throws(() => reorderCatalogue(items, ["one"]));
});

test("template parses dollar amounts into cents and imports only unpublished custom drafts", () => {
  const rows = parseCatalogueCsv(catalogueTemplate);
  assert.equal(rows[0].value, 10000); assert.equal(rows[0].increment, 500);
  const items = appendCatalogueDrafts([], rows, 12345);
  assert.equal(items[0].isPublished, false); assert.equal(items[0].source, "custom");
  assert.equal(items[0].ends, 12345); assert.equal(items[0].price, 3000);
  assert.deepEqual(items[0].bids, []); assert.equal(items[0].sold, false);
});
test("CSV accepts BOM, reordered columns, quoted commas, escaped quotes and multiline descriptions", () => {
  const csv = '\uFEFFimage,buyNow,increment,start,value,category,donor,description,title\r\n,0,2.50,10,50,Experiences,"A, B","Line 1\nLine 2 with ""quotes""","Gift, pack"\r\n';
  const [row] = parseCatalogueCsv(csv);
  assert.equal(row.title, "Gift, pack"); assert.equal(row.donor, "A, B");
  assert.equal(row.description, 'Line 1\nLine 2 with "quotes"'); assert.equal(row.increment, 250);
});
test("invalid money, excess precision, unsafe image URLs and invalid Buy Now fail before import", () => {
  for (const [before, after] of [["100.00", "1e3"], ["100.00", "-5"], ["100.00", "1.001"], ["30.00,5.00,0", "30.00,5.00,20"], [",0,\r\n", ",0,javascript:alert(1)\r\n"]]) {
    assert.throws(() => parseCatalogueCsv(catalogueTemplate.replace(before, after)));
  }
});
test("extra or duplicate headers, private supplier fields and malformed quoting are rejected", () => {
  assert.throws(() => parseCatalogueCsv(catalogueTemplate.replace("image\r\n", "nonprofitCostCents\r\n")));
  assert.throws(() => parseCatalogueCsv(catalogueTemplate.replace("donor,category", "title,category")));
  assert.throws(() => parseCatalogueCsv(catalogueTemplate + '"unclosed'));
  assert.throws(() => parseCatalogueCsv(catalogueTemplate.replace('"Sample item"', '"Sample item"suffix')));
  const rows = parseCatalogueCsv(catalogueTemplate);
  assert.throws(() => appendCatalogueDrafts([], [{ ...rows[0], source: "give-holidays" } as never], 123));
  assert.throws(() => appendCatalogueDrafts([], [{ ...rows[0], isPublished: true } as never], 123));
});
test("all-or-nothing validation and capacity checks preserve existing catalogue", () => {
  const rows = parseCatalogueCsv(catalogueTemplate);
  const initial = appendCatalogueDrafts([], rows, 123);
  const before = JSON.stringify(initial);
  assert.throws(() => appendCatalogueDrafts(initial, [...rows, { ...rows[0], start: 0 }], 123));
  assert.throws(() => appendCatalogueDrafts(initial, Array(200).fill(rows[0]), 123));
  assert.equal(JSON.stringify(initial), before);
  const result = appendCatalogueDrafts(initial, rows, 123);
  assert.equal(result[0], initial[0]); assert.notEqual(result[1].id, result[0].id);
});
test("empty files, excess rows and oversized files are rejected; missing details remain reviewable", () => {
  assert.throws(() => parseCatalogueCsv(""));
  assert.throws(() => parseCatalogueCsv("x".repeat(250001)));
  const [header, row] = catalogueTemplate.trim().split("\r\n");
  assert.throws(() => parseCatalogueCsv(header + "\n" + Array(201).fill(row).join("\n")));
  assert.deepEqual(catalogueWarnings({ description: "", donor: "", image: "", value: 0 }), ["Missing description", "Missing donor", "Missing photo", "Missing value"]);
});
