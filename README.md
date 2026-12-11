# MC-Status MCP Server (`@mc-status/mcp`)

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![MC-Status API Docs](https://img.shields.io/badge/API%20Docs-mc--status.com-4ade80)](https://www.mc-status.com/en/api-docs)

A lightweight [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for checking live **Minecraft: Java Edition** and **Minecraft: Bedrock Edition** server status, player counts, versions, MOTD, latency, 30-day uptime, and generating embeddable status badges & banners using the free, keyless [MC-Status Public API](https://www.mc-status.com/en/api-docs).

## Features

- **No API key or account required** — works out of the box over `stdio`.
- **Java & Bedrock support** — query either edition (including DNS SRV resolution for Java and custom ports) or check both concurrently.
- **Catalog analytics** — returns 24h / 7d / 30d uptime, monthly votes, and Geyser/Bedrock join port when a server is listed on [MC-Status.com](https://www.mc-status.com).
- **Side-by-side comparison** — ping and rank up to 10 servers by online status and player count.
- **Embeddable widgets** — generate ready-to-paste Markdown badges, HTML banners, BBCode banners, and vote links matching the [MC-Status Banner Builder](https://www.mc-status.com/en/widgets).

---

## Try Online & Quality Score on Glama

[![@mc-status/mcp MCP server](https://glama.ai/mcp/servers/MiXeR54/mc-status-mcp/badges/score.svg)](https://glama.ai/mcp/servers/MiXeR54/mc-status-mcp)

You can inspect this server's tools, check its quality score on the [Glama MCP Server Directory](https://glama.ai/mcp/servers/MiXeR54/mc-status-mcp), and test tool calls interactively in your browser using the [Glama MCP Inspector](https://glama.ai/mcp/inspector) before installing.

---

## Quick Start

Run directly with `npx` (requires Node.js 20+):

```bash
npx -y @mc-status/mcp
```

### Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "mc-status": {
      "command": "npx",
      "args": ["-y", "@mc-status/mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add mc-status -- npx -y @mc-status/mcp
```

### Cursor & Windsurf

Add the server to `.cursor/mcp.json` (or Windsurf's `mcp_config.json`):

```json
{
  "mcpServers": {
    "mc-status": {
      "command": "npx",
      "args": ["-y", "@mc-status/mcp"]
    }
  }
}
```

### VS Code

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "mc-status": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@mc-status/mcp"]
    }
  }
}
```

---

## Available Tools

### 1. `check_minecraft_server`

Check live status, player counts, version, MOTD, latency, Bedrock join port, and catalog uptime/votes for any public Minecraft server.

| Parameter     | Type                            | Default  | Description                                                                        |
| ------------- | ------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `address`     | `string`                        | required | Server host, IPv4, or bracketed IPv6 with optional `:port` (e.g. `mc.hypixel.net`) |
| `edition`     | `"java" \| "bedrock" \| "both"` | `"java"` | Edition to check (`both` queries Java & Bedrock in parallel)                       |
| `includeIcon` | `boolean`                       | `false`  | Include base64 PNG favicon in JSON output                                          |

### 2. `compare_minecraft_servers`

Check up to 10 Minecraft servers concurrently and return a sorted Markdown comparison table (online servers and highest player counts first).

| Parameter   | Type                  | Default  | Description                                 |
| ----------- | --------------------- | -------- | ------------------------------------------- |
| `addresses` | `string[]` (1–10)     | required | List of 1 to 10 server addresses to compare |
| `edition`   | `"java" \| "bedrock"` | `"java"` | Edition to query for all addresses          |

### 3. `get_minecraft_server_embed`

Generate live Markdown README badges, HTML banners, BBCode banners, and vote links for any server in the MC-Status catalog.

| Parameter    | Type                                                                           | Default   | Description                                                                   |
| ------------ | ------------------------------------------------------------------------------ | --------- | ----------------------------------------------------------------------------- |
| `address`    | `string`                                                                       | required  | Server host or IP address                                                     |
| `edition`    | `"java" \| "bedrock"`                                                          | `"java"`  | Minecraft edition                                                             |
| `variant`    | `"wide" \| "compact" \| "bar" \| "vote" \| "mini" \| "listed" \| "monitored"`  | `"wide"`  | Banner shape and size                                                         |
| `color`      | `"green" \| "blue" \| "amber" \| "purple" \| "slate"`                          | `"green"` | Accent color                                                                  |
| `caption`    | `string` (max 40 chars)                                                        | —         | Custom label (shown on `bar` and `vote` shapes)                               |
| `locale`     | `"en" \| "de" \| "es" \| "fr" \| "id" \| "ja" \| "pt" \| "ru" \| "vi" \| "zh"` | `"en"`    | Page locale for generated links                                               |
| `serverName` | `string` (max 100 chars)                                                       | —         | Optional display name for image `alt` text (defaults to catalog slug or host) |

---

## Rate Limits & Configuration

- **Caching:** Responses are cached for 60 seconds per `(edition, host, port)`.
- **Rate Limits:** 1,200 requests/hour and up to 600 fresh pings/hour per IP address.
- **Hidden Servers:** Servers whose owners opted out on MC-Status return `403 SERVER_HIDDEN`.
- **Custom API Origin (optional):** Set `MC_STATUS_API_URL` if testing against a staging or local API instance (defaults to `https://api.mc-status.com`).

## Related MC-Status Resources

- [MC-Status Server List & Checker](https://www.mc-status.com)
- [Public Status API Documentation](https://www.mc-status.com/en/api-docs)
- [Live Banner & Badge Builder](https://www.mc-status.com/en/widgets)
- [Votifier / NuVotifier Port Tester](https://www.mc-status.com/en/tools/votifier-tester)

## Development

```bash
npm install
npm run check-types
npm test
```

## License

[MIT](./LICENSE)
