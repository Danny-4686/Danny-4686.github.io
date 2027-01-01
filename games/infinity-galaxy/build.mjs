import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const blood = process.env.BLOOD_BIN || "blood";
const version = execFileSync(blood, ["--version"], { encoding: "utf8" });
if (!version.startsWith("blood 0.0.29 "))
  throw Error(`Expected Blood 0.0.29, received ${version}`);
for (const args of [
  ["check"],
  ["lint"],
  ["test", "--engine", "vm"],
  [
    "build",
    "simulation.main",
    "--target",
    "wasm32-unknown-unknown",
    "--emit",
    "cdylib",
    "-o",
    join(root, "simulation.wasm"),
  ],
])
  execFileSync(blood, args, {
    cwd: join(root, "simulation"),
    stdio: "inherit",
  });
console.log(
  "Static game ready. Serve the repository root; no bundler or runtime CDN required.",
);
