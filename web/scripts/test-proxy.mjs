import http from "node:http";

// Browser tests use the same localhost origin as the local stack while their
// one-off container remains on the Compose network for PostgreSQL access.
http.createServer((request, response) => {
  const upstream = http.request({
    hostname: "web",
    port: 3000,
    method: request.method,
    path: request.url,
    headers: request.headers,
  }, (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode, upstreamResponse.headers);
    upstreamResponse.pipe(response);
  });
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502);
    response.end("Frontend is unavailable");
  });
  request.pipe(upstream);
}).listen(3000, "127.0.0.1");
