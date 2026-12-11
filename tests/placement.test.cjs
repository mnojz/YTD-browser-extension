const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../content/placement.js"), "utf8");

test("candidate rows are checked once and preserve placement preference", () => {
  const first = { visible: false };
  const second = { visible: true };
  const layout = { containers: [".primary", ".secondary"] };
  const checks = [];
  const YtdContent = {
    createWatch: () => ({}),
    isRendered(row) {
      checks.push(row);
      return row.visible;
    },
  };
  const document = {
    querySelectorAll: (selector) => selector === ".primary" ? [first] : [first, second],
  };
  vm.runInNewContext(source, { YtdContent, document });
  assert.equal(YtdContent.placement.resolveTarget(layout).container, second);
  assert.deepEqual(checks, [first, second]);

  checks.length = 0;
  second.visible = false;
  assert.equal(YtdContent.placement.resolveTarget(layout).container, first);
  assert.deepEqual(checks, [first, second]);
});
