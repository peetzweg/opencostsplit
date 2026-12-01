import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SITE_URL } from "../app.config.ts";

// A machine's directory of its own, before groups.ts reads where it is.
const dir = mkdtempSync(join(tmpdir(), "costsplit-server-test-"));
process.env.SPACES_DIR = dir;
delete process.env.SPACES_URL;
const { currentServer, setUp } = await import("./groups.ts");
const OLD = "https://costsplit.phil-czek.workers.dev";
const file = join(dir, "server.txt");
const fresh = () => rmSync(file, { force: true });
test.after(() => rmSync(dir, { recursive: true, force: true }));

test("the app's old address is today's: the same server", () => {
  assert.equal(currentServer(OLD), SITE_URL);
  assert.equal(currentServer(`${OLD}/`), SITE_URL);
  assert.equal(currentServer("http://localhost:5181"), "http://localhost:5181");
  assert.equal(currentServer(SITE_URL), SITE_URL);
});

test("a new machine: the app's own address, written down once something is on it", () => {
  fresh();
  assert.equal(setUp(), SITE_URL);
  assert.ok(!existsSync(file), "nothing written while only looking around");
  assert.equal(setUp({ keep: true }), SITE_URL);
  assert.equal(readFileSync(file, "utf8"), SITE_URL);
});

test("a machine that saved the old address uses today's, and saves it so, quietly", () => {
  fresh();
  writeFileSync(file, `${OLD}\n`);
  assert.equal(setUp(), SITE_URL);
  assert.equal(readFileSync(file, "utf8"), SITE_URL);
});

test("links of either address go to the same machine's groups, whichever it saved", () => {
  for (const saved of [OLD, SITE_URL])
    for (const linkFrom of [OLD, SITE_URL]) {
      fresh();
      writeFileSync(file, saved);
      assert.equal(setUp({ link: `${linkFrom}/join/0123456789abcdef#token` }), SITE_URL, `${saved} with a link from ${linkFrom}`);
    }
  fresh();
  assert.equal(setUp({ link: `${OLD}/transfer#0123456789abcdef.tok`, keep: true }), SITE_URL, "a new machine given an old link");
  assert.equal(readFileSync(file, "utf8"), SITE_URL);
});

test("another server is still another server", () => {
  fresh();
  writeFileSync(file, SITE_URL);
  assert.throws(() => setUp({ link: "http://localhost:5181/join/0123456789abcdef#token" }), /That link is for http:\/\/localhost:5181/);
  process.env.SPACES_URL = OLD;
  assert.equal(setUp(), OLD, "$SPACES_URL is taken as given");
  delete process.env.SPACES_URL;
});
