import { build } from "vite";
import { copyFileSync } from "node:fs";

await build({
  configFile: false,
  publicDir: false,
  build: {
    emptyOutDir: false,
    sourcemap: true,
    lib: {
      entry: "src/capture/pageRenderer.ts",
      name: "DevverPageCapture",
      formats: ["iife"],
      fileName: () => "devver-capture.iife.js",
    },
  },
});
copyFileSync("dist/devver-capture.iife.js", "public/devver-capture.iife.js");
copyFileSync("node_modules/html2canvas-pro/LICENSE", "public/devver-capture.LICENSE.txt");
copyFileSync("node_modules/html2canvas-pro/LICENSE", "dist/devver-capture.LICENSE.txt");
