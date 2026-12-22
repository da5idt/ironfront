// `npm run measure`: plays the whole Matches the tests pin and prints how each went.
//
// The measuring itself is TypeScript (measure.ts) because it imports the tests' own
// staging from src/opponent/testing/stage.ts. Node cannot follow the repo's
// extensionless imports, so Vite, which is already a dependency, loads the module
// the way it loads one for server-side rendering. No config file is read and
// nothing is served, watched or written.
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  root: new URL("../..", import.meta.url).pathname,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  await server.ssrLoadModule("/scripts/measure/measure.ts");
} finally {
  await server.close();
}
