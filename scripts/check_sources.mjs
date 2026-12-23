import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const sourcesPath = path.join(rootDir, "sources.json");
const readmePath = path.join(rootDir, "README.md");

const TIMEOUT_MS = 10000;

function formatBeijingTime(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return formatter.format(date).replace(/\//g, "-");
}

async function checkSource(item) {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(item.url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        // 模拟 TVBox / 影视仓客户端 UA，减少误拦截
        "User-Agent": "okhttp/4.12.0",
        Accept: "*/*",
      },
    });
    const latency = Date.now() - start;
    const text = await res.text();
    const ok = res.ok && text && text.trim().length > 20;

    return {
      ...item,
      ok,
      status: ok ? `🟢 可用 (${latency}ms)` : `🟡 异常 (HTTP ${res.status})`,
    };
  } catch (err) {
    const reason = err?.name === "AbortError" ? "超时" : "无法连接";
    return {
      ...item,
      ok: false,
      status: `🔴 ${reason}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

function buildTable(results) {
  const header = [
    "| 名称 | 类型 | 实测状态 | 接口地址（复制使用） | 说明 |",
    "| :--- | :---: | :---: | :--- | :--- |",
  ];
  const rows = results.map(
    (r) =>
      `| **${r.name}** | ${r.type} | ${r.status} | \`${r.url}\` | ${r.note || "-"} |`,
  );
  return [...header, ...rows].join("\n");
}

function replaceBlock(content, startTag, endTag, replacement) {
  const regex = new RegExp(`${startTag}[\\s\\S]*?${endTag}`);
  if (!regex.test(content)) {
    throw new Error(`未在 README.md 中找到标记: ${startTag} ... ${endTag}`);
  }
  return content.replace(regex, `${startTag}\n${replacement}\n${endTag}`);
}

async function main() {
  const sources = JSON.parse(fs.readFileSync(sourcesPath, "utf8"));
  const results = await Promise.all(sources.map(checkSource));
  const okCount = results.filter((r) => r.ok).length;
  const nowStr = formatBeijingTime();

  let readme = fs.readFileSync(readmePath, "utf8");
  readme = replaceBlock(
    readme,
    "<!-- LAST_UPDATED_START -->",
    "<!-- LAST_UPDATED_END -->",
    `> 🕒 最近自动测活时间：**${nowStr} (UTC+8)** ｜ 当前基础源可用：**${okCount} / ${results.length}**`,
  );
  readme = replaceBlock(
    readme,
    "<!-- SOURCES_START -->",
    "<!-- SOURCES_END -->",
    buildTable(results),
  );

  fs.writeFileSync(readmePath, readme, "utf8");
  console.log(`Updated README.md at ${nowStr} (${okCount}/${results.length} ok)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
