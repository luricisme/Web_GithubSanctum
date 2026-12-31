/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, like the Next.js server.js it loads */
// The first file of the server process (contracts/desktop-shell.md, "Bridge"). It waits for the
// shell's `init`, leaves the bridge where src/lib/desktop/bridge.ts looks for it, then starts the
// Next.js server of the working directory. Plain JavaScript: it is shipped as it is.
const { join } = require("node:path");

process.parentPort.once("message", ({ data }) => {
  globalThis[Symbol.for("githubsanctum.desktop")] = {
    init: data,
    post: (message) => process.parentPort.postMessage(message),
    listen: (listener) =>
      process.parentPort.on("message", (event) => listener(event.data)),
  };
  require(join(process.cwd(), "server.js"));
});
