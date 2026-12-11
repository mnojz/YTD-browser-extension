// Run: node tests/render-watch-fixture.cjs > /tmp/ytd-watch-check.html
// Open the generated HTML in Zen or Chromium and check the result on the page.
const fs = require("node:fs");
const path = require("node:path");
const { content_scripts: [entry] } = require("../manifest.json");
const root = path.resolve(__dirname, "..");
const readProjectFile = (file) => fs.readFileSync(path.join(root, file), "utf8");

const styles = entry.css.map(readProjectFile).join("\n");
const scripts = entry.js.map(readProjectFile).join("\n")
  .replaceAll("window.location", "fixtureLocation");
const fixture = fs.readFileSync(path.join(__dirname, "watch-fixture.html"), "utf8");
process.stdout.write(fixture.replace("<!-- styles -->", () => styles)
  .replace("<!-- scripts -->", () => scripts));
