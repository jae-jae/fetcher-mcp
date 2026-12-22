import { it } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startServer } from "../build/server.js";
import { HttpTransportProvider } from "../build/transports/http.js";

it("serves three concurrent sessions and closes them independently", async () => {
  const provider = new HttpTransportProvider("127.0.0.1", 0);
  await startServer(provider);
  const base = `http://127.0.0.1:${provider.server.address().port}`;
  const transports = [
    new StreamableHTTPClientTransport(new URL("/mcp", base)),
    new StreamableHTTPClientTransport(new URL("/mcp", base)),
    new SSEClientTransport(new URL("/sse", base)),
  ];
  const clients = transports.map((_, i) =>
    new Client({ name: `client-${i}`, version: "1.0.0" })
  );

  try {
    for (const [i, client] of clients.entries()) {
      await client.connect(transports[i]);
    }
    assert.notEqual(transports[0].sessionId, transports[1].sessionId);
    const results = await Promise.all(clients.map((client) =>
      client.listTools({}, { timeout: 3000 })
    ));
    for (const { tools } of results) {
      assert.ok(tools.some((tool) => tool.name === "fetch_url"));
    }

    const id = transports[0].sessionId;
    await transports[0].terminateSession();
    assert.equal(provider.transports.streamable[id], undefined);
    await Promise.all([clients[1].ping(), clients[2].ping()]);
  } finally {
    await Promise.all(clients.map((client) => client.close()));
    await provider.close();
  }
});

it("removes the SSE session when connecting the server fails", async () => {
  const provider = new HttpTransportProvider("127.0.0.1", 0);
  await provider.connect(() => ({
    async connect() {
      throw new Error("Connection failed");
    },
  }));

  try {
    const { port } = provider.server.address();
    const response = await fetch(`http://127.0.0.1:${port}/sse`);
    assert.equal(response.status, 500);
    assert.match(await response.text(), /Connection failed/);
    assert.deepEqual(Object.keys(provider.transports.sse), []);
  } finally {
    await provider.close();
  }
});
