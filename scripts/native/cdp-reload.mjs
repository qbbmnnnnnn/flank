// Reload a smoke-instance webview with a script injected before any page script,
// then report what the page recorded (exceptions, rejections) during startup.
//   node scripts/native/cdp-reload.mjs <port> <dock|panel|main> ["<prelude js>"]
const [port, which, prelude = ""] = process.argv.slice(2);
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
    const frames = (details.stackTrace?.callFrames ?? []).slice(0, 10).map((call) => `  ${call.functionName || "<anonymous>"} ${call.url.replace(/^http:\/\/localhost:1420/, "")}:${call.lineNumber + 1}:${call.columnNumber + 1}`);
    events.push(`exception: ${details.exception?.description ?? details.text}\n${frames.join("\n")}`);
  } else if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) {
    events.push(`${message.params.type}: ${message.params.args.map((argument) => argument.value ?? argument.description ?? "").join(" ")}`);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const requestId = ++id;
    pending.set(requestId, resolve);
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
await send("Runtime.enable");
await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", {
  source: `
    window.__flankRejections = [];
    window.addEventListener("unhandledrejection", (event) => {
      const reason = event.reason;
      window.__flankRejections.push(typeof reason === "object" ? JSON.stringify(reason, Object.getOwnPropertyNames(reason ?? {})) : String(reason));
    });
    window.__flankErrors = [];
    window.addEventListener("error", (event) => window.__flankErrors.push(String(event.error?.stack ?? event.message)));
    ${prelude}
  `,
});
await send("Page.reload");
await new Promise((resolve) => setTimeout(resolve, 5000));
const recorded = await send("Runtime.evaluate", { expression: "JSON.stringify({ rejections: window.__flankRejections, errors: window.__flankErrors })", returnByValue: true });
console.log("recorded:", recorded.result?.result?.value);
console.log(events.length ? events.join("\n") : "(no console errors or warnings)");
socket.close();
