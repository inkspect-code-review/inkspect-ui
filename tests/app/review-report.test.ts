import test from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

test("modular review reports preserve findings, scores, coverage and safe content", async () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const local = join(root, ".local");
  await mkdir(local, { recursive: true });
  const dir = await mkdtemp(join(local, "report-render-test-"));
  try {
    const out = join(dir, "render.cjs");
    await build({ absWorkingDir: root, entryPoints: ["tests/app/fixtures/review-report-render.tsx"], bundle: true, platform: "node", target: "node22", format: "cjs",
      plugins: [{
        name: "next-image",
        setup(build) {
          build.onResolve({ filter: /^next\/image$/ }, () => ({ path: "next/image", namespace: "next-component" }));
          build.onLoad({ filter: /.*/, namespace: "next-component" }, () => ({
            contents: 'export default require("next/image.js").default;', resolveDir: root,
          }));
        },
      }],
      external:["linkedom","@aws-sdk/client-s3","@aws-sdk/client-sesv2","@better-auth/core","@better-auth/passkey","@fontsource-variable/manrope","@pubb/sdk","@smithy/eventstream-codec","@smithy/util-utf8","better-auth","class-variance-authority","cmdk","cn","lucide-react","next","nodemailer","pg","radix-ui","react","react-dom","react-qr-code","sharp","tw-animate-css","@hono/node-server","hono"], jsx: "automatic", loader: { ".css": "empty" }, outfile: out, logLevel: "silent" });
    // Let the nested runner discover the report fixture tests.
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    await promisify(execFile)(process.execPath, ["--test", out], { env }).catch(error => { throw new Error(error.stdout || error.message, { cause: error }); });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
