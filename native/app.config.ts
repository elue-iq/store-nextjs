// Two apps from one code base. The git branch decides which one a build is (no flag to remember):
// branch `amplify` (live) → production, any other branch (`dev`) → beta. APP_VARIANT=beta|production
// overrides it (CI, EAS):
// - production: «ÉLUE» (com.elueiq.app) for the App Store and Google Play, on the live backend.
// - beta (and Expo Go): «ÉLUE Beta» (com.elueiq.app.beta) for TestFlight / Play internal testing,
//   on the test site's backend, so trying things never touches real orders.

// @ts-ignore: Node module, read by Expo when it builds (no Node types in the app).
import { execSync } from "node:child_process";
// @ts-ignore: Node module.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
// @ts-ignore: Node module.
import { join } from "node:path";
import {
  withAndroidManifest,
  withAppBuildGradle,
  withAppDelegate,
  withDangerousMod,
  withInfoPlist,
  withStringsXml,
  type ConfigPlugin,
} from "expo/config-plugins";
import type { ConfigContext, ExpoConfig } from "expo/config";

function branch(): string {
  try {
    return execSync("git rev-parse --abbrev-ref HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}
const live = process.env.APP_VARIANT ? process.env.APP_VARIANT === "production" : branch() === "amplify";
const shown = live ? "ÉLUE" : "ÉLUE Beta";

// Android: the name under the icon (the native project name stays plain letters, see `name`).
const withAndroidLabel: ConfigPlugin<string> = (config, label) =>
  withStringsXml(config, (c) => {
    const strings = c.modResults.resources.string ?? [];
    const row = strings.find((s) => s.$.name === "app_name");
    if (row) row._ = label;
    else strings.push({ $: { name: "app_name" }, _: label });
    c.modResults.resources.string = strings;
    return c;
  });

// Android: switching to right-to-left (forcesRTL) or the phone's language must not restart the
// screen (it would mount the app twice and can reset its state).
const withNoRestartOnLocale: ConfigPlugin = (config) =>
  withAndroidManifest(config, (c) => {
    const main = c.modResults.manifest.application?.[0]?.activity?.find((a) => a.$["android:name"] === ".MainActivity");
    if (main) {
      const have = new Set(String(main.$["android:configChanges"] ?? "").split("|").filter(Boolean));
      for (const k of ["locale", "layoutDirection"]) have.add(k);
      main.$["android:configChanges"] = [...have].join("|");
    }
    return c;
  });

// Android release builds signed with ÉLUE's upload key when scripts/app.mjs gives it (as Gradle
// properties: the key file and alias, and the passwords typed there or kept in the Mac's
// ~/.gradle/gradle.properties). Without it (a local Release run), the debug key as before.
const withUploadKey: ConfigPlugin = (config) =>
  withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (!g.includes("ELUE_UPLOAD_STORE_FILE")) {
      g = g.replace(
        /signingConfigs \{\n(\s*)debug \{/,
        (_m, sp) =>
          `signingConfigs {\n${sp}release {\n${sp}    if (findProperty('ELUE_UPLOAD_STORE_FILE')) {\n` +
          `${sp}        storeFile file(findProperty('ELUE_UPLOAD_STORE_FILE'))\n` +
          `${sp}        storePassword findProperty('ELUE_UPLOAD_STORE_PASSWORD')\n` +
          `${sp}        keyAlias findProperty('ELUE_UPLOAD_KEY_ALIAS')\n` +
          `${sp}        keyPassword findProperty('ELUE_UPLOAD_KEY_PASSWORD')\n` +
          `${sp}    }\n${sp}}\n${sp}debug {`,
      );
      g = g.replace(
        /(release \{[^}]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig findProperty('ELUE_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
      );
    }
    c.modResults.contents = g;
    return c;
  });

// iPhone: the window. Since Expo SDK 58 (iOS 27) the window is made by SceneDelegate, which UIKit
// should call when the app's scene connects. Built with Xcode 27.3 for the iOS 27.2 simulator it
// never is: the class is found, but the scene's delegate turns out to be SwiftUI's AppSceneDelegate
// (log «ELUE: scene active, delegate AppSceneDelegate, windows 0»), so nothing makes a window,
// React Native never starts and the screen stays black after the splash (19 Dec 2026).
// Safety net: when the scene becomes active and no window exists, the app delegate makes one and
// starts React Native itself, the same two calls Expo's SceneDelegate makes. Where the
// SceneDelegate works the window already exists and this does nothing. Logs (Console app →
// simulator/phone → search «ELUE:») say which one made the window.
const SCENE_CLASS = "SceneDelegate";
const withSceneWindow: ConfigPlugin = (config) => {
  config = withInfoPlist(config, (c) => {
    const roles = (c.modResults as any).UIApplicationSceneManifest?.UISceneConfigurations?.UIWindowSceneSessionRoleApplication;
    for (const r of Array.isArray(roles) ? roles : []) r.UISceneDelegateClassName = SCENE_CLASS;
    return c;
  });
  config = withAppDelegate(config, (c) => {
    const ret = "    return super.application(application, didFinishLaunchingWithOptions: launchOptions)\n  }\n";
    if (c.modResults.language === "swift" && !c.modResults.contents.includes("ELUE: launch") && c.modResults.contents.includes(ret)) {
      c.modResults.contents = c.modResults.contents.replace(
        ret,
        `    // ÉLUE: safety net for the iOS 27 scene start-up (app.config.ts, withSceneWindow).
    let roles = ((Bundle.main.object(forInfoDictionaryKey: "UIApplicationSceneManifest") as? [String: Any])?["UISceneConfigurations"] as? [String: Any])?["UIWindowSceneSessionRoleApplication"] as? [[String: Any]]
    let sceneClass = roles?.first?["UISceneDelegateClassName"] as? String ?? "(none)"
    NSLog("ELUE: launch, scene delegate %@ %@", sceneClass, NSClassFromString(sceneClass) == nil ? "NOT FOUND" : "found")
    NotificationCenter.default.addObserver(self, selector: #selector(elueSceneDidActivate(_:)), name: UIScene.didActivateNotification, object: nil)
${ret}
  // ÉLUE: the scene is on screen. If nothing made a window (the scene delegate was never called),
  // make it here and start React Native, as Expo's SceneDelegate would have.
  @objc func elueSceneDidActivate(_ note: Notification) {
    guard let scene = note.object as? UIWindowScene else { return }
    let sceneDelegate = scene.delegate.map { String(describing: type(of: $0)) } ?? "none"
    NSLog("ELUE: scene active, delegate %@, windows %ld", sceneDelegate, scene.windows.count)
    guard window == nil, scene.keyWindow == nil, let factory = reactNativeFactory else { return }
    let window = UIWindow(windowScene: scene)
    self.window = window
    factory.startReactNative(withModuleName: reactNativeFactoryModuleName, in: window, initialProperties: nil, launchOptions: nil)
    NSLog("ELUE: window made by the app delegate")
  }
`,
      );
    }
    return c;
  });
  return withDangerousMod(config, [
    "ios",
    (c) => {
      const file = join(c.modRequest.platformProjectRoot, c.modRequest.projectName ?? "", "SceneDelegate.swift");
      if (existsSync(file)) {
        const src = readFileSync(file, "utf8");
        if (src.includes(`@objc(${SCENE_CLASS})`) && !src.includes("ELUE: window")) {
          writeFileSync(
            file,
            src.replace("internal import Expo\n", "internal import Expo\nimport UIKit\n").replace(
              "  // Extension point for config plugins.\n",
              `  // Extension point for config plugins.
  override func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    NSLog("ELUE: scene delegate called")
    super.scene(scene, willConnectTo: session, options: connectionOptions)
    NSLog("ELUE: window %@ by the scene delegate", window == nil ? "MISSING" : "made")
  }
`,
            ),
          );
        }
      }
      return c;
    },
  ]);
};

// Build numbers: scripts/app.mjs gives each build its own from the date and time (always higher
// than the last upload); without them, the numbers in app.json.
const iosBuild = process.env.ELUE_IOS_BUILD;
const androidBuild = Number(process.env.ELUE_ANDROID_BUILD) || undefined;

// Firebase's file for Android notifications (Firebase console → Project settings → the Android
// apps com.elueiq.app and com.elueiq.app.beta → google-services.json). Public values, no secret.
const googleServices = existsSync("./google-services.json") ? "./google-services.json" : undefined;

export default ({ config }: ConfigContext): ExpoConfig => {
  const base: ExpoConfig = {
    ...(config as ExpoConfig),
    // Plain letters: the native project and target are named from this (É made the Mac and Expo's
    // cloud name them differently). What people see is CFBundleDisplayName / app_name.
    name: live ? "ELUE" : "ELUE Beta",
    ios: {
      ...config.ios,
      infoPlist: { ...config.ios?.infoPlist, CFBundleDisplayName: shown },
      bundleIdentifier: live ? "com.elueiq.app" : "com.elueiq.app.beta",
      ...(iosBuild ? { buildNumber: iosBuild } : {}),
    },
    android: {
      ...config.android,
      package: live ? "com.elueiq.app" : "com.elueiq.app.beta",
      ...(androidBuild ? { versionCode: androidBuild } : {}),
      ...(googleServices ? { googleServicesFile: googleServices } : {}),
      // Nothing the app doesn't use (Google Play asks about every permission).
      blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"],
    },
    extra: { ...config.extra, stage: live ? "live" : "test" },
  };
  return withSceneWindow(withUploadKey(withNoRestartOnLocale(withAndroidLabel(base, shown))));
};
