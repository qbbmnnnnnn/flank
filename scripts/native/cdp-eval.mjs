// Quick CDP probe: evaluate an expression in the smoke instance's dock / panel webview.
//   node scripts/native/cdp-eval.mjs <port> <dock|panel|main> "<expression>"
const [port, which, expression] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const match = { dock: (url) => url.endsWith("#/dock"), panel: (url) => url.endsWith("#/dock-panel"), main: (url) => url.endsWith("#/") }[which];
const target = targets.find((entry) => match(entry.url));
if (!target) {
  console.error("targets:", targets.map((entry) => entry.url));
  process.exit(2);
}
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
const result = await new Promise((resolve) => {
  socket.addEventListener("message", (event) => resolve(JSON.parse(event.data)));
  socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
});
console.log(JSON.stringify(result.result?.result?.value ?? result.result?.exceptionDetails ?? result, null, 2));
socket.close();
