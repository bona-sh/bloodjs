import { marked } from "marked";

function buildMarkdownDocument(sections = 40) {
  const parts = [
    "# Distributed Query Engine RFC & API Reference\n",
    "This document specifies the **wire protocol**, _execution pipeline_, and `SQL/JSON` planner semantics.\n",
    "> **Note:** All timestamps use [RFC 3339](https://datatracker.ietf.org/doc/html/rfc3339) in UTC.\n",
  ];

  for (let s = 1; s <= sections; s++) {
    parts.push(`\n## ${s}. Subsystem Module \`engine.v${s}\`\n`);
    parts.push(
      `Section **${s}** covers partition routing, *adaptive batching*, and ~~legacy polling~~ streaming cursors. ` +
        `See [Endpoint #${s}](https://docs.example.com/api/v2/module-${s}?ref=spec "Module ${s}") and ` +
        `![Architecture Diagram ${s}](https://cdn.example.com/diagrams/mod-${s}.png).\n`,
    );

    parts.push("\n### Configuration Parameters\n");
    parts.push("| Parameter | Type | Default | Description |\n");
    parts.push("| :--- | :---: | ---: | :--- |\n");
    for (let r = 1; r <= 6; r++) {
      parts.push(
        `| \`opt_${s}_${r}\` | \`int64\` | \`${r * 128}\` | Controls **buffer window ${r}** with _backoff_ and \`retry=${r}\` |\n`,
      );
    }

    parts.push("\n### Implementation Checklist\n");
    parts.push(`- [x] Validate schema headers for shard \`shard-${s}\`\n`);
    parts.push(`- [x] Stream chunks via [protocol spec](#section-${s})\n`);
    parts.push(`  - Sub-step A: verify checksum using \`crc32c(payload)\`\n`);
    parts.push(`  - Sub-step B: emit telemetry span **\`query.exec.${s}\`**\n`);
    parts.push(`- [ ] Enable zero-copy compaction for partition > \`${s * 1024}\` MiB\n`);

    parts.push("\n### Example Request\n");
    parts.push("```ts\n");
    parts.push(`export async function runQuery${s}(client: QueryClient, tenantId: string) {\n`);
    parts.push(`  const res = await client.execute({ module: "v${s}", tenantId, limit: ${s * 25} });\n`);
    parts.push(`  if (!res.ok) throw new Error("Query ${s} failed: " + res.code);\n`);
    parts.push(`  return res.rows.filter((row) => row.score >= 0.95);\n`);
    parts.push("}\n```\n");

    parts.push("\n> Nested quote for section " + s + ":\n");
    parts.push("> > Latency budget is **p99 < 18ms** under `10,000 req/s` sustained load.\n");
  }

  return parts.join("\n");
}

const MARKDOWN_DOC = buildMarkdownDocument(40);

export function runIteration() {
  const html = marked.parse(MARKDOWN_DOC, { gfm: true, breaks: false });
  return html.length;
}

export function validate(result) {
  if (typeof result !== "number" || result < 80_000) {
    throw new Error("Unexpected Marked HTML output size: " + result);
  }
}
