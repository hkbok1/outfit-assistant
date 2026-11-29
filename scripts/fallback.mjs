// 构建产物兜底：把 index.html 复制为 404.html，供静态托管做 SPA 回退。
// Vite 不把根 index.html 复制进 public，因此在 build 末尾由脚本生成。
import { copyFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, "dist");
const index = path.join(dist, "index.html");

if (!existsSync(index)) process.exit(0);
copyFileSync(index, path.join(dist, "404.html"));
console.log("[fallback] dist/404.html generated");
