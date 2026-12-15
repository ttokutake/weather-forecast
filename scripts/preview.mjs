import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { assets, buildAssets, dist } from "./assets.mjs";

const host = "127.0.0.1";
const port = Number(process.env.WEATHER_PREVIEW_PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(
    "WEATHER_PREVIEW_PORT must be a TCP port between 1 and 65535",
  );
}
await buildAssets();
createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const path = (req.url ?? "").split("?", 1)[0];
  const file = path === "/" ? "index.html" : path.slice(1);
  if (!assets.has(file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL(file, dist));
    res
      .writeHead(200, {
        "Content-Type": assets.get(file),
        "Content-Length": data.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(500).end();
  }
}).listen(port, host, () => console.log(`http://${host}:${port}/`));
