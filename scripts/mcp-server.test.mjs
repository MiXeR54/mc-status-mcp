import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const {
  createMcStatusMcpServer,
  createStatusClient,
  McStatusApiError,
  buildEmbedSnippets,
  extractSlugFromCatalogUrl,
  escapeMarkdownInline,
  PACKAGE_NAME,
  PACKAGE_VERSION
} = await import("../dist/index.js");

const SAMPLE_ONLINE = {
  online: true,
  host: "play.example.com",
  port: 25565,
  edition: "java",
  bedrockPort: 19132,
  players: { online: 128, max: 500 },
  version: { name: "Paper 1.21.4", protocol: 769 },
  motd: {
    raw: "§aExample §7| §eSurvival",
    clean: "Example | Survival"
  },
  icon: "data:image/png;base64,AAAA",
  latency: 38,
  catalog: {
    listed: true,
    id: "cm4x0example0000",
    url: "https://www.mc-status.com/servers/example?ref=api",
    uptime24h: 100,
    uptime7d: 99.65,
    uptime30d: 98.9,
    votesMonth: 42,
    badge: "https://www.mc-status.com/badge/server/cm4x0example0000",
    banner: "https://www.mc-status.com/banner/server/cm4x0example0000"
  },
  cachedAt: "2026-12-11T12:00:00.000Z",
  expiresAt: "2026-12-11T12:01:00.000Z"
};

const SAMPLE_UNLISTED_OFFLINE = {
  online: false,
  host: "down.example.com",
  port: 25565,
  edition: "java",
  bedrockPort: null,
  players: null,
  version: null,
  motd: null,
  icon: null,
  latency: null,
  catalog: {
    listed: false,
    id: null,
    url: null,
    uptime24h: null,
    uptime7d: null,
    uptime30d: null,
    votesMonth: null,
    badge: null,
    banner: null
  },
  cachedAt: "2026-12-11T12:00:00.000Z",
  expiresAt: "2026-12-11T12:01:00.000Z"
};

async function connectTestClient(fetchStatus) {
  const server = createMcStatusMcpServer({
    client: { fetchStatus }
  });
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ]);

  return {
    client,
    async close() {
      await Promise.all([client.close(), server.close()]);
    }
  };
}

// ─── Registry manifests ──────────────────────────────────────────────

test("package.json, server.json, and glama.json match Official MCP Registry limits", async () => {
  const [pkgRaw, serverRaw, glamaRaw] = await Promise.all([
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../server.json", import.meta.url), "utf8"),
    readFile(new URL("../glama.json", import.meta.url), "utf8")
  ]);

  const pkg = JSON.parse(pkgRaw);
  const srv = JSON.parse(serverRaw);
  const glama = JSON.parse(glamaRaw);

  assert.equal(pkg.name, "@mc-status/mcp");
  assert.equal(PACKAGE_NAME, pkg.name);
  assert.equal(PACKAGE_VERSION, pkg.version);
  assert.equal(pkg.mcpName, srv.name);
  assert.equal(pkg.version, srv.version);
  assert.equal(srv.packages[0]?.identifier, pkg.name);
  assert.equal(srv.packages[0]?.version, pkg.version);
  assert.ok(srv.title.length >= 1 && srv.title.length <= 100);
  assert.ok(srv.description.length >= 1 && srv.description.length <= 100);
  assert.ok(glama.maintainers.includes("MiXeR54"));

  const distFiles = await readdir(new URL("../dist", import.meta.url));
  assert.equal(
    distFiles.some((name) => name.endsWith(".d.ts.map")),
    false,
    "dist/ must not emit .d.ts.map files when src/ is omitted from npm package"
  );
});

// ─── Embed helpers & escaping ────────────────────────────────────────

test("embed snippets build canonical URLs and escape HTML/Markdown injection", () => {
  assert.equal(
    extractSlugFromCatalogUrl(
      "https://www.mc-status.com/servers/hypixel?ref=api",
      "cm1"
    ),
    "hypixel"
  );
  assert.equal(extractSlugFromCatalogUrl(null, "cm1"), "cm1");

  const styled = buildEmbedSnippets({
    serverId: "cm1",
    identifier: "hypixel",
    serverName: '§aEvil"\n><script>[x](y)',
    locale: "ru",
    variant: "vote",
    color: "blue",
    caption: "§6Join\nNow!\u0000"
  });

  assert.equal(
    styled.bannerUrl,
    "https://www.mc-status.com/banner/server/cm1/vote-blue/Join%20Now!"
  );
  assert.equal(
    styled.pageUrl,
    "https://www.mc-status.com/ru/servers/hypixel?ref=button&vote"
  );
  assert.ok(!styled.htmlBanner.includes('"><script>'));
  assert.ok(styled.htmlBanner.includes("Evil&quot; &gt;&lt;script&gt;"));
  assert.ok(styled.markdownBadge.includes("\\[x\\](y)"));
  assert.ok(!styled.markdownBadge.includes("\n"));
  assert.ok(!styled.markdownBadge.includes("§a"));
  assert.ok(!styled.htmlBanner.includes("§a"));
});

// ─── MCP Tools ───────────────────────────────────────────────────────

test("lists all three read-only tools", async () => {
  const { client, close } = await connectTestClient(async () => SAMPLE_ONLINE);
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((t) => t.name),
      [
        "check_minecraft_server",
        "compare_minecraft_servers",
        "get_minecraft_server_embed"
      ]
    );
    for (const tool of tools) {
      assert.equal(tool.annotations?.readOnlyHint, true);
      assert.equal(tool.annotations?.destructiveHint, false);
    }
  } finally {
    await close();
  }
});

test("check_minecraft_server strips icon by default and supports includeIcon=true", async () => {
  const { client, close } = await connectTestClient(async () => SAMPLE_ONLINE);
  try {
    const compact = await client.callTool({
      name: "check_minecraft_server",
      arguments: { address: "play.example.com", edition: "java" }
    });
    assert.equal(compact.isError, undefined);
    const compactText = compact.content[0].text;
    assert.match(compactText, /128\/500/);
    assert.match(compactText, /"hasIcon": true/);
    assert.ok(!compactText.includes("data:image/png;base64,AAAA"));

    const full = await client.callTool({
      name: "check_minecraft_server",
      arguments: {
        address: "play.example.com",
        edition: "java",
        includeIcon: true
      }
    });
    assert.ok(full.content[0].text.includes("data:image/png;base64,AAAA"));
  } finally {
    await close();
  }
});

test("check_minecraft_server handles edition='both' with partial or total failure", async () => {
  const { client, close } = await connectTestClient(async (edition) => {
    if (edition === "bedrock") {
      throw new McStatusApiError(400, "PRIVATE_ADDRESS", "Private address");
    }
    return SAMPLE_ONLINE;
  });

  try {
    const partial = await client.callTool({
      name: "check_minecraft_server",
      arguments: { address: "play.example.com", edition: "both" }
    });
    assert.equal(partial.isError, undefined);
    assert.match(partial.content[0].text, /play\.example\.com:25565 \(java\)/);
    assert.match(partial.content[0].text, /PRIVATE_ADDRESS/);
  } finally {
    await close();
  }
});

test("compare_minecraft_servers sorts online players descending and keeps failures", async () => {
  const responses = new Map([
    [
      "small.example.com",
      {
        ...SAMPLE_ONLINE,
        host: "small.example.com",
        players: { online: 5, max: 20 }
      }
    ],
    [
      "big.example.com",
      {
        ...SAMPLE_ONLINE,
        host: "big.example.com",
        players: { online: 250, max: 500 }
      }
    ],
    ["off.example.com", SAMPLE_UNLISTED_OFFLINE]
  ]);

  const { client, close } = await connectTestClient(async (_ed, address) => {
    const hit = responses.get(address);
    if (!hit) {
      throw new McStatusApiError(403, "SERVER_HIDDEN", "Hidden by owner");
    }
    return hit;
  });

  try {
    const result = await client.callTool({
      name: "compare_minecraft_servers",
      arguments: {
        addresses: [
          "off.example.com",
          "small.example.com",
          "hidden.example.com",
          "big.example.com"
        ],
        edition: "java"
      }
    });
    assert.equal(result.isError, false);
    const text = result.content[0].text;
    const bigPos = text.indexOf("big.example.com:25565");
    const smallPos = text.indexOf("small.example.com:25565");
    const offPos = text.indexOf("down.example.com:25565");
    assert.ok(bigPos > -1 && smallPos > bigPos && offPos > smallPos);
    assert.match(text, /SERVER_HIDDEN/);
  } finally {
    await close();
  }
});

test("get_minecraft_server_embed handles listed and unlisted servers", async () => {
  const { client, close } = await connectTestClient(async (_ed, address) => {
    return address === "play.example.com"
      ? SAMPLE_ONLINE
      : SAMPLE_UNLISTED_OFFLINE;
  });

  try {
    const listed = await client.callTool({
      name: "get_minecraft_server_embed",
      arguments: {
        address: "play.example.com",
        variant: "bar",
        color: "purple",
        caption: "Join SMP",
        locale: "en"
      }
    });
    assert.equal(listed.isError, undefined);
    assert.match(
      listed.content[0].text,
      /https:\/\/www\.mc-status\.com\/banner\/server\/cm4x0example0000\/bar-purple\/Join%20SMP/
    );
    assert.match(
      listed.content[0].text,
      /https:\/\/www\.mc-status\.com\/en\/servers\/example\?ref=badge/
    );
    assert.match(listed.content[0].text, /\[\!\[example status\]/);

    const customName = await client.callTool({
      name: "get_minecraft_server_embed",
      arguments: {
        address: "play.example.com",
        serverName: "Example Survival Network"
      }
    });
    assert.match(
      customName.content[0].text,
      /\[\!\[Example Survival Network status\]/
    );

    const unlisted = await client.callTool({
      name: "get_minecraft_server_embed",
      arguments: { address: "down.example.com", locale: "ru" }
    });
    assert.equal(unlisted.isError, undefined);
    assert.match(unlisted.content[0].text, /not yet listed/i);
    assert.match(
      unlisted.content[0].text,
      /https:\/\/www\.mc-status\.com\/ru\/servers/
    );
  } finally {
    await close();
  }
});

test("returns isError=true with code and Retry-After on API rate limits", async () => {
  const { client, close } = await connectTestClient(async () => {
    throw new McStatusApiError(
      429,
      "TOO_MANY_REQUESTS",
      "Too many requests, please slow down",
      60
    );
  });

  try {
    const res = await client.callTool({
      name: "check_minecraft_server",
      arguments: { address: "play.example.com" }
    });
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /TOO_MANY_REQUESTS/);
    assert.match(res.content[0].text, /Retry after 60s/);
  } finally {
    await close();
  }
});

test("check_minecraft_server edition='both' returns isError=true when both editions fail", async () => {
  const { client, close } = await connectTestClient(async () => {
    throw new McStatusApiError(403, "SERVER_HIDDEN", "Hidden");
  });

  try {
    const res = await client.callTool({
      name: "check_minecraft_server",
      arguments: { address: "hidden.example", edition: "both" }
    });
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /SERVER\\?_HIDDEN/);
  } finally {
    await close();
  }
});

test("createStatusClient builds encoded URLs and parses API errors", async () => {
  const calls = [];
  const client = createStatusClient({
    baseUrl: "https://api.mc-status.com/",
    fetchImpl: async (url) => {
      calls.push(String(url));
      if (calls.length === 1) {
        return new Response(JSON.stringify(SAMPLE_ONLINE), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return new Response(
        JSON.stringify({
          error: "Service temporarily unavailable",
          code: "TEMPORARILY_UNAVAILABLE"
        }),
        {
          status: 503,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "30"
          }
        }
      );
    }
  });

  const ok = await client.fetchStatus("bedrock", "[2001:db8::1]:19133");
  assert.equal(ok.online, true);
  assert.equal(
    calls[0],
    "https://api.mc-status.com/v1/status/bedrock/%5B2001%3Adb8%3A%3A1%5D%3A19133"
  );

  await assert.rejects(client.fetchStatus("java", "mc.hypixel.net"), (err) => {
    assert.equal(err instanceof McStatusApiError, true);
    assert.equal(err.status, 503);
    assert.equal(err.code, "TEMPORARILY_UNAVAILABLE");
    assert.equal(err.retryAfterSeconds, 30);
    return true;
  });
});

test("createStatusClient rejects '..' and path characters without calling fetch", async () => {
  let called = 0;
  const client = createStatusClient({
    fetchImpl: async () => {
      called += 1;
      return new Response(JSON.stringify(SAMPLE_ONLINE), { status: 200 });
    }
  });

  for (const bad of ["", "   ", ".", "..", "example.com/path", "a b.com"]) {
    await assert.rejects(client.fetchStatus("java", bad), (err) => {
      assert.equal(err instanceof McStatusApiError, true);
      assert.equal(err.status, 400);
      assert.equal(err.code, "VALIDATION_ERROR");
      return true;
    });
  }
  assert.equal(called, 0);
});

test("escapes hostile server-supplied MOTD and version strings in Markdown outputs", async () => {
  const hostile = {
    ...SAMPLE_ONLINE,
    version: { name: "Paper 1.21 | InjectedCol", protocol: 769 },
    motd: {
      raw: "§a![s](https://attacker.example/p)\n[x](javascript:alert(1)) <img src=x onerror=alert(1)>",
      clean:
        "![s](https://attacker.example/p)\n[x](javascript:alert(1)) <img src=x onerror=alert(1)>"
    }
  };

  assert.equal(
    escapeMarkdownInline("§aA | B\n![img](u)"),
    "A \\| B / \\!\\[img\\]\\(u\\)"
  );

  const { client, close } = await connectTestClient(async () => hostile);
  try {
    const single = await client.callTool({
      name: "check_minecraft_server",
      arguments: { address: "play.example.com", edition: "java" }
    });
    const singleMd = single.content[0].text.split("\n\n```json")[0];
    assert.match(singleMd, /Server-reported version \(untrusted\):/);
    assert.match(singleMd, /Server-reported MOTD \(untrusted\):/);
    assert.ok(singleMd.includes("\\!\\[s\\]\\("));
    assert.ok(singleMd.includes("\\[x\\]\\("));
    assert.ok(singleMd.includes("\\<img"));
    assert.ok(!/(?<!\\)<img/.test(singleMd));
    assert.ok(!/(?<!\\)\[x\]\(/.test(singleMd));
    assert.ok(singleMd.includes("Paper 1.21 \\| InjectedCol"));

    const compared = await client.callTool({
      name: "compare_minecraft_servers",
      arguments: { addresses: ["play.example.com"], edition: "java" }
    });
    const tableRow = compared.content[0].text
      .split("\n")
      .find((line) => line.startsWith("| play.example.com:25565"));
    assert.ok(tableRow);
    // Count unescaped pipe separators: 6 columns => 7 unescaped pipes.
    const unescapedPipes = tableRow.replace(/\\\|/g, "").split("|").length - 1;
    assert.equal(unescapedPipes, 7);
  } finally {
    await close();
  }
});
