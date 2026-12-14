import { build } from "vite";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

for (const name of ["recorder", "player"]) {
  await build({
    configFile: false, publicDir: false,
    build: {
      emptyOutDir: false, sourcemap: true,
      lib: {entry: `src/replay/${name}.ts`, name: `DevverDOM${name}`, formats: ["iife"], fileName: () => `devver-${name}.iife.js`},
    },
  });
  copyFileSync(`dist/devver-${name}.iife.js`, `public/devver-${name}.iife.js`);
}

const licenses = [
  ["rrweb, rrweb-snapshot, rrdom, @rrweb/record, @rrweb/replay, @rrweb/types, @rrweb/utils (MIT)", "licenses/rrweb-MIT.txt"],
  ["mitt (MIT)", "node_modules/mitt/LICENSE"],
  ["@xstate/fsm (MIT)", "node_modules/@xstate/fsm/LICENSE"],
  ["base64-arraybuffer (MIT)", "node_modules/base64-arraybuffer/LICENSE"],
].map(([name, path]) => `${name}\n\n${readFileSync(path, "utf8")}`).join("\n\n----------------------------------------\n\n");
writeFileSync("dist/devver-replay.LICENSE.txt", licenses);
copyFileSync("dist/devver-replay.LICENSE.txt", "public/devver-replay.LICENSE.txt");
