// Evaluate an expression in a smoke-instance webview and report every exception
// and console message it produces for the next two seconds.
//   node scripts/native/cdp-watch.mjs <port> <dock|panel|main> "<expression>"
const [port, which, expression] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const match = { dock: (url) => url.endsWith("#/dock"), panel: (url) => url.endsWith("#/dock-panel"), main: (url) => url.endsWith("#/") }[which];
const target = targets.find((entry) => match(entry.url));
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
const events = [];
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  } else if (message.method === "Runtime.exceptionThrown") {
    const details = message.params.exceptionDetails;
    const frame = details.stackTrace?.callFrames?.[0];
    events.push([
      `exception: ${details.exception?.description ?? details.text}`,
      frame ? `  at ${frame.functionName || "<anonymous>"} ${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber + 1}` : "",
      details.stackTrace?.callFrames?.slice(1, 8).map((call) => `  ${call.functionName || "<anonymous>"} ${call.url}:${call.lineNumber + 1}:${call.columnNumber + 1}`).join("\n"),
    ].filter(Boolean).join("\n"));
  } else if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) {
    events.push(`${message.params.type}: ${message.params.args.map((argument) => argument.value ?? argument.description ?? "").join(" ")}`);
  } else if (message.method === "Log.entryAdded" && message.params.entry.level !== "verbose") {
    const entry = message.params.entry;
    events.push(`log.${entry.level}: ${entry.text}${entry.url ? ` (${entry.url}:${entry.lineNumber})` : ""}`);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const requestId = ++id;
    pending.set(requestId, resolve);
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
await send("Runtime.enable");
await send("Log.enable");
const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
console.log("result:", JSON.stringify(result.result?.result?.value ?? result.result?.result?.exceptionDetails ?? result.result?.result));
const wait = Number(process.env.FLANK_WATCH_MS ?? 4000);
await new Promise((resolve) => setTimeout(resolve, wait));
console.log(events.length ? events.join("\n") : "(no exceptions or console errors/warnings)");
socket.close();
