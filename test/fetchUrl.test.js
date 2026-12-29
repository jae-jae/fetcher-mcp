import { it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fetchUrl } from "../build/tools/fetchUrl.js";

const PAGE_HTML =
  "<html><head><title>Success</title></head><body>Successful page content</body></html>";

async function withLocalServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const originalAllow = process.env.FETCHER_MCP_ALLOW_PRIVATE_IPS;
  process.env.FETCHER_MCP_ALLOW_PRIVATE_IPS = "true";
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    await run(baseUrl);
  } finally {
    if (originalAllow === undefined) {
      delete process.env.FETCHER_MCP_ALLOW_PRIVATE_IPS;
    } else {
      process.env.FETCHER_MCP_ALLOW_PRIVATE_IPS = originalAllow;
    }
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

// fetch_url is the singular counterpart to fetch_urls, but had no test coverage
// of its own: every existing test in this directory exercises fetch_urls.

it("fetches a single page and returns extracted Markdown by default", async () => {
  await withLocalServer(
    (req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(PAGE_HTML);
    },
    async (baseUrl) => {
      const result = await fetchUrl({
        url: `${baseUrl}/page.html`,
        timeout: 2000,
        debug: false,
      });
      const text = result.content[0].text;

      assert.ok(text.includes("Title: Success"));
      assert.ok(text.includes(`URL: ${baseUrl}/page.html`));
      assert.ok(text.includes("Successful page content"));
      // Markdown conversion always runs when returnHtml is not set, regardless
      // of whether Readability's extraction succeeded or fell back to the
      // full page — turndown strips any HTML tags either way.
      assert.doesNotMatch(text, /<[a-z][^>]*>/i);
    },
  );
});

it("returns raw HTML instead of Markdown when returnHtml is set", async () => {
  await withLocalServer(
    (req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(PAGE_HTML);
    },
    async (baseUrl) => {
      const result = await fetchUrl({
        url: `${baseUrl}/page.html`,
        returnHtml: true,
        timeout: 2000,
        debug: false,
      });
      const text = result.content[0].text;

      assert.ok(text.includes("Successful page content"));
      // With returnHtml the turndown conversion is skipped entirely, so the
      // extracted (or, on Readability failure, full) HTML keeps its tags.
      assert.match(text, /<[a-z][^>]*>/i);
    },
  );
});

it("skips content extraction and conversion when returnText is set", async () => {
  await withLocalServer(
    (req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(PAGE_HTML);
    },
    async (baseUrl) => {
      const result = await fetchUrl({
        url: `${baseUrl}/page.html`,
        returnText: true,
        timeout: 2000,
        debug: false,
      });
      const text = result.content[0].text;

      assert.ok(text.includes("Title: Success"));
      assert.ok(text.includes("Successful page content"));
      // innerText() never retains markup, independent of extractContent.
      assert.doesNotMatch(text, /<[a-z][^>]*>/i);
    },
  );
});

it("truncates content to exactly maxLength characters", async () => {
  const longBody = "Lorem ipsum dolor sit amet. ".repeat(20); // ~560 chars
  await withLocalServer(
    (req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<html><head><title>Long</title></head><body>${longBody}</body></html>`);
    },
    async (baseUrl) => {
      const result = await fetchUrl({
        url: `${baseUrl}/page.html`,
        maxLength: 50,
        timeout: 2000,
        debug: false,
      });
      const text = result.content[0].text;
      const marker = "Content:\n\n";
      const contentStart = text.indexOf(marker) + marker.length;
      const extracted = text.slice(contentStart);

      assert.equal(extracted.length, 50);
    },
  );
});

it("rejects a call with no url before touching the network", async () => {
  await assert.rejects(() => fetchUrl({}), /URL parameter is required/);
});

it("rejects a disallowed protocol before touching the network", async () => {
  await assert.rejects(
    () => fetchUrl({ url: "file:///etc/passwd" }),
    /protocol "file:" is not allowed/,
  );
});
