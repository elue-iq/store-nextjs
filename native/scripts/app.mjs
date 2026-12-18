#!/usr/bin/env node
// One command for each job (run in ~/DEV/store-nextjs/native, see RELEASE.md):
//
//   npm run dev              ÉLUE Beta on the iPhone simulator, live reload (dev branch, test backend)
//   npm run dev:android      the same on the Android emulator / a phone on USB
//   npm run check            ÉLUE Beta on the iPhone simulator as a Release build (what testers get)
//   npm run check:android    the same on Android
//   npm run build:ios        ÉLUE Beta → TestFlight (archived and uploaded, no Xcode clicks)
//   npm run build:android    ÉLUE Beta → an APK, installed on the emulator / phone if one is on
//   npm run release:ios      ÉLUE (live, amplify branch) → App Store Connect
//   npm run release:android  ÉLUE (live, amplify branch) → the .aab for Google Play
//
// Every build gets its own build number from the date and time, so it is always higher than the
// last upload: iOS «261218.1745» (yymmdd.hhmm), Android minutes since 2026 (+1000). The version
// people see (1.4.0) stays in app.json: change it there for a new release.
// Android signing: the upload key (~/DEV/Keys/elue-release.jks, alias elue-release). Its passwords
// are asked here (typed hidden, never saved) unless ~/.gradle/gradle.properties holds them.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const NATIVE = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(NATIVE, "build");
const TEAM = "P7QC45R9LQ";
const KEYSTORE = process.env.ELUE_KEYSTORE ?? join(homedir(), "DEV/Keys/elue-release.jks");
const KEY_ALIAS = process.env.ELUE_KEY_ALIAS ?? "elue-release";

const [job, platform] = process.argv.slice(2);
const extra = process.argv.slice(4);
const live = job === "release";
const variant = live ? "production" : "beta";
const branch = live ? "amplify" : "dev";
const appName = live ? "ELUE" : "ELUEBeta";
const bundle = live ? "com.elueiq.app" : "com.elueiq.app.beta";

const say = (s) => console.log(`\n\x1b[1m▸ ${s}\x1b[0m`);
const fail = (s) => {
  console.error(`\n\x1b[31m✗ ${s}\x1b[0m\n`);
  process.exit(1);
};
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: NATIVE, ...opts, env: { ...process.env, ...opts.env } });
  if (r.status !== 0) fail(`${cmd} ${args.join(" ")} failed (exit ${r.status}).`);
}
const out = (cmd, args) => spawnSync(cmd, args, { cwd: NATIVE, encoding: "utf8" }).stdout?.trim() ?? "";

// ---- Build numbers ---------------------------------------------------------------------------

const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const IOS_BUILD = `${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}.${now.getHours() * 100 + now.getMinutes()}`;
const ANDROID_BUILD = Math.floor((now.getTime() - Date.UTC(2026, 0, 1)) / 60000) + 1000;
const version = JSON.parse(readFileSync(join(NATIVE, "app.json"), "utf8")).expo.version;
const env = { APP_VARIANT: variant, ELUE_IOS_BUILD: IOS_BUILD, ELUE_ANDROID_BUILD: String(ANDROID_BUILD) };

// ---- Git: the right branch, up to date -------------------------------------------------------

function syncBranch() {
  const changed = out("git", ["status", "--porcelain", "--untracked-files=no"]);
  if (changed) {
    fail(
      `You have local changes, so I won't switch or pull:\n${changed}\n\n` +
        `Keep them: commit them. Drop them: git checkout -- <file>  (e.g. git checkout -- native/app.json)`,
    );
  }
  say(`git: ${branch}, latest`);
  run("git", ["checkout", branch, "--"]);
  run("git", ["pull", "--ff-only", "-q"]);
  run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"]);
}
const backToDev = () => live && spawnSync("git", ["checkout", "dev", "--"], { cwd: NATIVE, stdio: "inherit" });

// ---- Native folders --------------------------------------------------------------------------

// The generated ios/ or android/ folder for this app (Beta or live). Made again from scratch for
// every upload, and for dev/check whenever what it is made from changed since last time (new
// native packages, app.json, app.config.ts, Beta ↔ live): an old folder misses new native code.
function fingerprint(p) {
  const h = createHash("sha256").update(`${p}|${variant}`);
  for (const f of ["package.json", "app.json", "app.config.ts"]) h.update(readFileSync(join(NATIVE, f)));
  return h.digest("hex");
}
function prebuild(p, { clean }) {
  const mark = join(NATIVE, p, ".elue-prebuild");
  const current = existsSync(mark) ? readFileSync(mark, "utf8").trim() : "";
  if (!clean && current === fingerprint(p)) return;
  say(`${p}: generating the ${appName} project from scratch`);
  run("npx", ["expo", "prebuild", "-p", p, "--clean"], { env });
  const check = p === "ios" ? out("grep", ["-rhom1", "PRODUCT_BUNDLE_IDENTIFIER = [^;]*", ...findPbxproj()]) : out("grep", ["-m1", "applicationId", "android/app/build.gradle"]);
  if (!check.includes(`${bundle}`) || (!live && !check.includes(".beta")) || (live && check.includes(".beta"))) fail(`Expected ${bundle}, got: ${check}`);
  writeFileSync(mark, fingerprint(p));
}
function findPbxproj() {
  const ios = join(NATIVE, "ios");
  if (!existsSync(ios)) return ["/dev/null"];
  return readdirSync(ios)
    .filter((f) => f.endsWith(".xcodeproj"))
    .map((f) => join(ios, f, "project.pbxproj"));
}

// ---- Android signing -------------------------------------------------------------------------

function hiddenInput(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    let s = "";
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          return resolve(s);
        }
        if (ch === "\u0003") process.exit(1);
        if (ch === "\u007f") s = s.slice(0, -1);
        else s += ch;
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function signingEnv() {
  if (!existsSync(KEYSTORE)) fail(`The upload key isn't at ${KEYSTORE}. Set ELUE_KEYSTORE=/path/to/elue-release.jks.`);
  const props = join(homedir(), ".gradle/gradle.properties");
  const saved = existsSync(props) && /ELUE_UPLOAD_STORE_PASSWORD\s*=/.test(readFileSync(props, "utf8"));
  const e = { ORG_GRADLE_PROJECT_ELUE_UPLOAD_STORE_FILE: KEYSTORE, ORG_GRADLE_PROJECT_ELUE_UPLOAD_KEY_ALIAS: KEY_ALIAS };
  if (saved) return e;
  say(`Android upload key (${KEY_ALIAS}): type its passwords (hidden, not saved)`);
  const store = await hiddenInput("  Keystore password: ");
  const key = (await hiddenInput("  Key password (Enter = the same): ")) || store;
  return { ...e, ORG_GRADLE_PROJECT_ELUE_UPLOAD_STORE_PASSWORD: store, ORG_GRADLE_PROJECT_ELUE_UPLOAD_KEY_PASSWORD: key };
}

// ---- The jobs --------------------------------------------------------------------------------

async function main() {
  if (!["dev", "check", "build", "release"].includes(job) || !["ios", "android"].includes(platform)) {
    fail("Use: npm run dev | dev:android | check | check:android | build:ios | build:android | release:ios | release:android");
  }
  syncBranch();
  try {
    if (job === "dev" || job === "check") {
      prebuild(platform, { clean: false });
      const release = job === "check";
      say(`${appName} ${version} on the ${platform === "ios" ? "iPhone simulator" : "Android emulator / phone"}${release ? " (Release)" : " (live reload)"}`);
      if (platform === "ios") run("npx", ["expo", "run:ios", ...(release ? ["--configuration", "Release"] : []), ...extra], { env });
      else run("npx", ["expo", "run:android", ...(release ? ["--variant", "release"] : []), ...extra], { env });
      return;
    }

    mkdirSync(OUT, { recursive: true });
    prebuild(platform, { clean: true });

    if (platform === "ios") {
      const archive = join(OUT, `${appName}-${version}-${IOS_BUILD}.xcarchive`);
      say(`Archiving ${appName} ${version} (${IOS_BUILD})`);
      run("xcodebuild", [
        "-workspace", `ios/${appName}.xcworkspace`,
        "-scheme", appName,
        "-configuration", "Release",
        "-destination", "generic/platform=iOS",
        "-archivePath", archive,
        "-allowProvisioningUpdates",
        "-quiet",
        "archive",
      ]);
      say(live ? "Uploading to App Store Connect" : "Uploading to TestFlight");
      run("xcodebuild", [
        "-exportArchive",
        "-archivePath", archive,
        "-exportPath", join(OUT, "export"),
        "-exportOptionsPlist", join(NATIVE, "scripts/ExportOptions.plist"),
        "-allowProvisioningUpdates",
      ]);
      say(
        live
          ? `Uploaded ÉLUE ${version} (${IOS_BUILD}). In App Store Connect: new version ${version} → pick this build → What's New → Submit for Review.`
          : `Uploaded ÉLUE Beta ${version} (${IOS_BUILD}). It shows in TestFlight in about 10–20 minutes.`,
      );
      return;
    }

    const sign = await signingEnv();
    const task = live ? "bundleRelease" : "assembleRelease";
    say(`Building ${appName} ${version} (${ANDROID_BUILD}) — ${live ? ".aab for Google Play" : "APK"}`);
    run("./gradlew", [task, "-q"], { cwd: join(NATIVE, "android"), env: { ...env, ...sign } });
    if (live) {
      const file = join(OUT, `ELUE-${version}-${ANDROID_BUILD}.aab`);
      copyFileSync(join(NATIVE, "android/app/build/outputs/bundle/release/app-release.aab"), file);
      spawnSync("open", ["-R", file]);
      say(`Ready: ${file}\n  Drag it into Play Console → Testing (or Production) → Create new release.`);
    } else {
      const file = join(OUT, `ELUE-Beta-${version}-${ANDROID_BUILD}.apk`);
      copyFileSync(join(NATIVE, "android/app/build/outputs/apk/release/app-release.apk"), file);
      const devices = out("adb", ["devices"]).split("\n").slice(1).filter((l) => /\tdevice$/.test(l));
      if (devices.length) {
        say("Installing on the connected emulator / phone");
        run("adb", ["install", "-r", file]);
      }
      say(`Ready: ${file}`);
    }
  } finally {
    backToDev();
  }
}

await main();
