import path from "node:path";
import { rm, symlink } from "node:fs/promises";

// Source lives in apps/api; output always lands in <repo>/dist/api regardless
// of the caller's working directory.
const apiRoot = path.resolve(import.meta.dir, "../..");
const repoRoot = path.resolve(apiRoot, "../..");
const outdir = path.join(repoRoot, "dist", "api");
const dependencies = path.join(apiRoot, "node_modules");

try {
  await rm(outdir, { recursive: true, force: true });
  const result = await Bun.build({
    entrypoints: [path.join(apiRoot, "src/index.ts")],
    outdir,
    target: "bun",
    // Keep application source and the generated Prisma client in the bundle.
    // Bare imports stay external, so the output links back to the workspace
    // install below instead of bundling third-party runtime packages.
    packages: "external",
    // Resolve the API tsconfig `@/*` paths from any working directory.
    tsconfig: path.join(apiRoot, "tsconfig.json"),
    naming: { entry: "index.js" },
    // The bundle runs from dist/api, so pin `import.meta.dir` (this define
    // applies to every bundled module) to keep the MEDIA_ROOT default at
    // apps/api/media. src/lib/env.ts is the only reader.
    define: {
      "import.meta.dir": JSON.stringify(path.join(apiRoot, "src", "lib")),
    },
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    process.exit(1);
  }

  // dist/api sits two levels below the API package; link the workspace
  // install so the external bare imports resolve from the output directory.
  await symlink(
    path.relative(outdir, dependencies),
    path.join(outdir, "node_modules"),
    "dir",
  );
  console.log(`API bundle written to ${outdir}`);
} catch (error) {
  console.error(error);
  process.exit(1);
}
