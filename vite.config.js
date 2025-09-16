import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  build: {
    ssr: true, // important for server-side bundle
    outDir: "dist-ssr",
  },
  ssr: {
    noExternal: ["vue", "vue-router", "pinia"], // make sure deps are bundled
  },
  resolve: {
    alias: {
      vue: "vue/dist/vue.esm-bundler.js", // <- force ESM build, avoids "module is not defined"
    },
  },
});
