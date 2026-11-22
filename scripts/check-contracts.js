#!/usr/bin/env node
/**
 * FlowFits API contract checker.
 *
 * Membandingkan path yang dipakai consumer (mobile Flutter + web Next.js)
 * dengan route yang benar-benar didaftarkan di Express.
 *
 * Jalankan dari root web-be:
 *   node scripts/check-contracts.js
 *
 * Path sibling bisa dioverride lewat env:
 *   MOBILE_DIR=../mobile-flutter WEB_DIR=../web-fe node scripts/check-contracts.js
 */

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..");
const WORKSPACE_ROOT = path.resolve(REPO_ROOT, "..");

// Mobile project ada di beberapa kemungkinan lokasi. Pilih yang benar-benar
// punya api_constants.dart, supaya checker tidak diam-diam melewatkan mobile
// (dulu path-nya hardcode "mobile-flutter" yang tidak ada -> hasilnya
// "Mobile constants : 0" dan selalu OK tanpa benar-benar mengecek apa pun).
const MOBILE_CANDIDATES = [
  path.join(WORKSPACE_ROOT, "Mobile_App", "flowfits_mobile"),
  path.join(WORKSPACE_ROOT, "mobile-flutter"),
  path.join(WORKSPACE_ROOT, "Mobile App", "flowfits_mobile"),
];

const MOBILE_DIR = path.resolve(
  process.env.MOBILE_DIR ||
    MOBILE_CANDIDATES.find((dir) =>
      fs.existsSync(path.join(dir, "lib", "core", "constants", "api_constants.dart"))
    ) ||
    MOBILE_CANDIDATES[0]
);
const WEB_DIR = path.resolve(
  process.env.WEB_DIR || path.join(WORKSPACE_ROOT, "web-fe")
);

function readFile(file) {
  return fs.readFileSync(file, "utf8");
}

function normalizePath(value) {
  let result = String(value).split("?")[0].trim();
  result = result.replace(/\$\{[^}]+\}/g, ":param");
  result = result.replace(/\/+$/, "");
  if (!result.startsWith("/")) result = `/${result}`;
  return result || "/";
}

function routePattern(routePath) {
  const escaped = routePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const withParams = escaped.replace(/:[A-Za-z0-9_]+/g, "[^/]+");
  return new RegExp(`^${withParams}$`);
}

function extractRoutes() {
  const sources = [
    { file: path.join(REPO_ROOT, "routes/auth.js"), prefix: "/api/v1/auth" },
    { file: path.join(REPO_ROOT, "routes/ai.js"), prefix: "/api/v1/ai" },
    { file: path.join(REPO_ROOT, "routes/api.js"), prefix: "/api/v1" },
  ];

  const routes = [];

  for (const { file, prefix } of sources) {
    if (!fs.existsSync(file)) {
      console.warn(`[WARN] Route file tidak ditemukan: ${file}`);
      continue;
    }

    const source = readFile(file);
    const matcher =
      /router\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g;

    let match;
    while ((match = matcher.exec(source)) !== null) {
      const method = match[1].toUpperCase();
      const routePath = normalizePath(`${prefix}${match[2]}`);

      routes.push({
        method,
        path: routePath,
        source: path.relative(REPO_ROOT, file),
        line: source.slice(0, match.index).split("\n").length,
      });
    }
  }

  return routes;
}

function walkFiles(dir, extensions, results = []) {
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === ".next" ||
      entry.name === "build" ||
      entry.name === ".dart_tool" ||
      entry.name === ".git"
    ) {
      continue;
    }

    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      walkFiles(fullPath, extensions, results);
      continue;
    }

    if (extensions.some((extension) => entry.name.endsWith(extension))) {
      results.push(fullPath);
    }
  }

  return results;
}

function extractConsumerCalls(file, prefix, lineOffset = 0) {
  const source = readFile(file);
  const calls = [];

  const matcher =
    /(?:api|serverGet|serverPost|serverPut|serverDelete|serverApi)\(\s*(['"`])([\s\S]*?)\1/g;

  let match;
  while ((match = matcher.exec(source)) !== null) {
    const raw = match[2];

    // Abaikan path yang jelas bukan endpoint API.
    if (!raw.startsWith("/")) continue;

    calls.push({
      path: normalizePath(`${prefix}${raw}`),
      source: path.relative(WORKSPACE_ROOT, file),
      line: source.slice(0, match.index).split("\n").length + lineOffset,
    });
  }

  return calls;
}

function extractMobileConstants() {
  const file = path.join(
    MOBILE_DIR,
    "lib/core/constants/api_constants.dart"
  );

  if (!fs.existsSync(file)) return [];

  const source = readFile(file);
  const calls = [];

  const matcher =
    /static\s+const\s+String\s+([A-Za-z0-9_]+)\s*=\s*'([^']*)'/g;

  let match;
  while ((match = matcher.exec(source)) !== null) {
    const name = match[1];
    const value = match[2];

    if (!value.startsWith("/")) continue;

    calls.push({
      // Base URL mobile sudah mencakup /api/v1, jadi endpoint relatif.
      path: normalizePath(`/api/v1${value}`),
      source: path.relative(WORKSPACE_ROOT, file),
      line: source.slice(0, match.index).split("\n").length,
      name,
    });
  }

  return calls;
}

// Path literal yang dipanggil langsung ke Dio, mis.
//   dioClient.get<dynamic>('/clients/$clientId/stats')
// Ini TIDAK lewat ApiConstants, jadi kalau tidak diekstrak terpisah route-nya
// tidak pernah dicek.
function extractMobileDioCalls() {
  const root = path.join(MOBILE_DIR, "lib");
  if (!fs.existsSync(root)) return [];

  const files = walkFiles(root, [".dart"]);
  const calls = [];
  const matcher = /dioClient\.(get|post|put|patch|delete)<[^>]*>\(\s*'([^']+)'/g;

  for (const file of files) {
    const source = readFile(file);
    let match;
    while ((match = matcher.exec(source)) !== null) {
      const raw = match[2];
      if (!raw.startsWith("/")) continue;

      calls.push({
        path: normalizePath(`/api/v1${raw}`),
        source: path.relative(WORKSPACE_ROOT, file),
        line: source.slice(0, match.index).split("\n").length,
        name: `${match[1].toUpperCase()} literal`,
      });
    }
  }

  return calls;
}

function extractWebCalls() {
  if (!fs.existsSync(WEB_DIR)) return [];

  const roots = [
    path.join(WEB_DIR, "src/lib"),
    path.join(WEB_DIR, "src/app"),
  ];

  const files = roots.flatMap((root) =>
    walkFiles(root, [".js", ".jsx", ".ts", ".tsx"])
  );

  return files.flatMap((file) =>
    extractConsumerCalls(file, "/api/v1")
  );
}

function main() {
  console.log("FlowFits API Contract Check");
  console.log("===========================");

  const routes = extractRoutes();
  const mobileCalls = [...extractMobileConstants(), ...extractMobileDioCalls()];
  const webCalls = extractWebCalls();
  const calls = [...mobileCalls, ...webCalls];

  const ignore = new Set([
    "/api/session", // route internal Next.js
    "/api/health", // health check
  ]);

  for (const call of calls) {
    if (call.path.startsWith("/api/session")) ignore.add(call.path);
  }

  const routePatterns = routes.map((route) => ({
    ...route,
    pattern: routePattern(route.path),
  }));

  const missing = [];
  const matched = new Set();

  for (const call of calls) {
    if (ignore.has(call.path)) continue;

    const route = routePatterns.find(
      (candidate) => candidate.pattern.test(call.path)
    );

    if (route) {
      matched.add(`${route.method} ${route.path}`);
      continue;
    }

    missing.push(call);
  }

  console.log(`Routes terdaftar : ${routes.length}`);
  console.log(`Consumer path    : ${calls.length}`);
  console.log(`Mobile paths      : ${mobileCalls.length}`);
  console.log(`Web calls        : ${webCalls.length}`);
  console.log("");

  if (missing.length > 0) {
    console.error("Path consumer tanpa route Express:");

    for (const item of missing) {
      const label = item.name ? ` [${item.name}]` : "";
      console.error(
        `  - ${item.path}${label}  (${item.source}:${item.line})`
      );
    }

    console.error("");
    console.error(`FAIL: ${missing.length} path tidak cocok.`);
    process.exit(1);
  }

  console.log(`OK: semua ${calls.length} path consumer punya route Express.`);
}

main();
