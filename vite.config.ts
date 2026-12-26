import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

const ROOT_DIR = resolve(process.cwd());

const EXTRA_PUBLIC_FILES = [
  "app-ads.txt",
  "robots.txt",
  "sitemap.xml",
  "favicon.png",
  "styles.css",
  "_headers",
];

function copyPublicStaticFiles() {
  return {
    name: "copy-zen-mahjong-public-files",
    writeBundle(outputOptions: { dir?: string }) {
      const outDir = outputOptions.dir;
      if (!outDir || !outDir.endsWith("/assets")) return;
      mkdirSync(outDir, { recursive: true });
      for (const file of EXTRA_PUBLIC_FILES) {
        cpSync(resolve(ROOT_DIR, file), resolve(outDir, file));
      }
      cpSync(resolve(ROOT_DIR, "images"), resolve(outDir, "images"), {
        recursive: true,
      });
    },
  };
}

export default defineConfig({
  publicDir: false,
  environments: {
    client: {
      build: {
        rollupOptions: {
          input: {
            main: resolve(ROOT_DIR, "index.html"),
            notFound: resolve(ROOT_DIR, "404.html"),
            support: resolve(ROOT_DIR, "support.html"),
            howToPlay: resolve(ROOT_DIR, "how-to-play-mahjong-solitaire.html"),
            tileGuide: resolve(ROOT_DIR, "mahjong-tile-guide.html"),
            largeTiles: resolve(ROOT_DIR, "large-tile-mahjong-android.html"),
            privacyPolicy: resolve(ROOT_DIR, "privacy_policy.html"),
            termsOfService: resolve(ROOT_DIR, "terms_of_service.html"),
          },
        },
      },
    },
  },
  plugins: [cloudflare(), copyPublicStaticFiles()],
});
