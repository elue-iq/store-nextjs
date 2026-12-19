# Releasing the ÉLUE app (iOS + Android)

Two apps come from the same code:

| | ÉLUE Beta | ÉLUE |
|---|---|---|
| For | testing (you and the team) | customers |
| Bundle / package | `com.elueiq.app.beta` | `com.elueiq.app` |
| Backend | dev (test orders) | live (real orders) |
| Branch | `dev` | `amplify` |
| Goes to | TestFlight «ÉLUE Beta» / your phone | App Store / Google Play |
| Home screen shows | «نسخة تجريبية · TEST» under the logo | nothing |

## The short way: one command each

Run in `~/DEV/store-nextjs/native`. Each one first switches to the right branch and pulls (it stops
if you have local changes), and every build gets its own build number from the date and time
(iOS `261218.1745`, Android minutes since 2026), so there is nothing to raise by hand. Only the
version people see (`version` in `app.json`, e.g. `1.4.0`) is yours to change for a new release.

| Command | What it does |
|---|---|
| `npm run dev` | ÉLUE Beta on the iPhone simulator, live reload (Metro starts by itself) |
| `npm run dev:android` | the same on the Android emulator / a phone on USB |
| `npm run check` | ÉLUE Beta on the iPhone simulator as a **Release** build: exactly what TestFlight gets |
| `npm run check:android` | the same on Android |
| `npm run build:ios` | ÉLUE Beta: archive + upload to **TestFlight**, no Xcode clicks |
| `npm run build:android` | ÉLUE Beta APK (in `native/build/`), installed on the emulator / phone if one is on |
| `npm run release:ios` | ÉLUE (live, `amplify` branch): archive + upload to **App Store Connect** → then Submit for Review there |
| `npm run release:android` | ÉLUE (live, `amplify` branch): signed `.aab` → uploaded to Google Play **Internal testing** (`-- --track=alpha` = Closed testing, `-- --track=production`). Without the Play key below: the `.aab` opens in Finder to drag into Play Console |

- To pick the simulator: `npm run dev -- --device` (or `npm run check -- --device`).
- `build:ios` / `release:ios` upload with the Apple account signed in to Xcode (Xcode → Settings → Accounts).
- Android builds ask for the upload key's passwords (typed hidden, never saved). To skip the
  question, put them once in `~/.gradle/gradle.properties` on the Mac:
  `ELUE_UPLOAD_STORE_PASSWORD=…` and `ELUE_UPLOAD_KEY_PASSWORD=…`

### Google Play upload (one-time setup)

`release:android` uploads by itself once a Google service-account key is on the Mac. You make the
key yourself; it never goes to Claude, into the repo, or into chat.

1. **Google Cloud Console** (console.cloud.google.com), with the Google account that owns the Play
   developer account: pick a project (or create one, e.g. «elue-play») → APIs & Services → Library →
   **Google Play Android Developer API** → **Enable**.
2. IAM & Admin → **Service accounts** → **Create service account** (name e.g. `play-upload`, no roles
   needed) → open it → **Keys** → Add key → Create new key → **JSON**. A `.json` file downloads.
3. Move it to **`~/DEV/Keys/play-upload.json`** (next to `elue-release.jks`). Keep a backup; never share it.
4. **Play Console** → Users and permissions → **Invite new users** → the service account's email
   (`play-upload@<project>.iam.gserviceaccount.com`, in the JSON as `client_email`) → App permissions
   → add **ÉLUE** → tick **Release apps to testing tracks** (and **Release to production…** if you
   want `--track=production`) → Invite user.
5. Run `npm run release:android`. If Google answers «permission denied» right after step 4, wait and
   try again later: a new service account can take a while to be accepted by Google Play.
- `release:*` needs the live website/backend deployed first ("deploy", section 3a).

The manual steps below do the same thing by hand.

---

> ⚠️ **Open the right folder.** The app is `~/DEV/store-nextjs/native/ios`. The folder
> `~/DEV/store-nextjs/mobile/` is the **old** app (the website inside a frame): never open or
> archive it. `xed ios` (run inside `native`) always opens the right project. If you open it by
> hand, open `native/ios/ELUEBeta.xcworkspace` (Beta) or `native/ios/ELUE.xcworkspace` (store),
> the **.xcworkspace**, not the .xcodeproj.

**Which app you build is decided by `expo prebuild`, not by Archive.**

Before a prebuild: quit Xcode, and keep nothing of your own inside `native/ios` (move Xcode's export
folders like `ELUEBeta 2026-…` to the Desktop): `prebuild --clean` deletes that folder. Always run the prebuild
command below first. Then check the name and bundle ID before you upload.

---

## Test on the Mac first (before any upload)

Run these in `~/DEV/store-nextjs/native` (quit Xcode and Android Studio first).

**Debug builds and Metro:** a Debug build (Xcode's Run, `npm run dev`) loads the app's code from
Metro, Expo's dev server on the Mac. The app has `expo-dev-client`, so a Debug build opens Expo's
launcher, which connects to Metro the same way Expo Go does (before it, a Debug build that didn't
find Metro stayed black). Release builds (Archive, `npm run check`, TestFlight, the stores) have the
code inside and don't use Metro or the launcher.

iPhone simulator, exactly what TestFlight gets (code inside, no Metro):
```
APP_VARIANT=beta npx expo run:ios --configuration Release --device
```
iPhone simulator for development (live reload, starts Metro):
```
APP_VARIANT=beta npx expo run:ios
```
Android emulator, release build (signed with a test key, fine on the Mac):
```
APP_VARIANT=beta npx expo prebuild -p android --clean   # once, if android/ is the live app
APP_VARIANT=beta npx expo run:android --variant release
```
Android for development:
```
APP_VARIANT=beta npx expo run:android
```
Staying in Xcode instead: Product → Scheme → Edit Scheme → Run → Build Configuration → **Release**.
The Beta shows «TEST» under the logo on Home.

---

## 0. Before every new upload: raise the numbers

In `native/app.json`:
- `version`: what people see (e.g. `1.2.0` → `1.2.1`). Raise it for a new release.
- `ios.buildNumber`: **must go up on every upload** (e.g. `"12"` → `"13"`).
- `android.versionCode`: **must go up on every upload** (e.g. `10` → `11`).

Then run the prebuild (step 1), so Xcode and Android Studio pick the numbers up.

---

## 1. Beta → TestFlight (iPhone)

```
cd ~/DEV/store-nextjs && git checkout dev && git pull
cd native && npm install
APP_VARIANT=beta npx expo prebuild -p ios --clean
grep -m1 PRODUCT_BUNDLE_IDENTIFIER ios/*.xcodeproj/project.pbxproj
xed ios
```
- The `grep` line must print **`com.elueiq.app.beta`**. If it prints `com.elueiq.app`, stop.
- Xcode's title bar must say **ELUEBeta.xcworkspace**. If it says `.xcodeproj`, the archive fails with
  "EXConstants.modulemap not found": quit Xcode and run `open ios/ELUEBeta.xcworkspace`.
- Xcode's title bar must say **ELUEBeta** (not "App"). If it says "App", you opened the old
  `mobile` folder: close it and run `xed ios` from `~/DEV/store-nextjs/native`.
- In Xcode, check that the target's **General** tab shows **ÉLUE Beta** and **com.elueiq.app.beta**.
- Then: **Product → Clean Build Folder** (⇧⌘K) → device = **Any iOS Device** → **Product → Archive** → **Distribute App** → **TestFlight**.
- In TestFlight it appears under **ÉLUE Beta**. Open it and look for «نسخة تجريبية · TEST» under the logo.

## 2. Beta on Android (emulator or your phone)

```
cd ~/DEV/store-nextjs && git checkout dev && git pull
cd native && npm install
APP_VARIANT=beta npx expo prebuild -p android --clean
grep applicationId android/app/build.gradle
open -a "Android Studio" android
```
- The `grep` line must show **`com.elueiq.app.beta`**.
- In Android Studio press **Run ▶**. If the app shows a red "Unable to load script" screen, that's a
  debug build looking for Metro. Start it in a second Terminal tab:
  ```
  cd ~/DEV/store-nextjs/native && npx expo start
  adb reverse tcp:8081 tcp:8081
  ```
  Then press R twice in the emulator.

---

## 3. Going live (production)

### 3a. The website and backend first
Tell Claude **"deploy"**. It merges `dev` into `amplify` and checks the build. Or run it yourself:
```
cd ~/DEV/store-nextjs
git fetch -q origin && git checkout -q -B amplify origin/amplify && git merge origin/dev --no-edit -q && git push -q origin amplify && git checkout -q dev
```
Wait until the `amplify` build is green in the Amplify console (about 10–15 min). The live app
needs the live backend to have the new features first.

### 3b. App Store (iPhone)
```
cd ~/DEV/store-nextjs && git checkout amplify -- && git pull
cd native && npm install
APP_VARIANT=production npx expo prebuild -p ios --clean
grep -m1 PRODUCT_BUNDLE_IDENTIFIER ios/*.xcodeproj/project.pbxproj
xed ios
```
- The `grep` line must print **`com.elueiq.app`** (no `.beta`). Xcode should show **ÉLUE**.
- **Product → Archive → Distribute App → App Store Connect**.
- In App Store Connect open **ÉLUE**, then: **+** next to iOS App → the new version number →
  pick the build → fill in "What's New" → **Submit for Review**. Review is usually 1–2 days.
- When you're done: `git checkout dev`.

### 3c. Google Play (Android)
```
cd ~/DEV/store-nextjs && git checkout amplify -- && git pull
cd native && npm install
APP_VARIANT=production npx expo prebuild -p android --clean
grep applicationId android/app/build.gradle
open -a "Android Studio" android
```
- The `grep` line must show **`com.elueiq.app`**.
- **Build → Generate Signed App Bundle or APK → Android App Bundle**
  - Key store: `/Users/sadeq/DEV/Keys/elue-release.jks`, alias `elue-release`. You type the passwords yourself.
  - Build variant: **release**.
- Upload the `.aab` (in `android/app/release/`) to Play Console → testing track or Production.
- **Never lose `elue-release.jks` or its passwords.** Keep a backup somewhere safe.
- When you're done: `git checkout dev`.

---

## Quick checks if something looks wrong

| You see | Meaning | Fix |
|---|---|---|
| TestFlight shows «ÉLUE» instead of «ÉLUE Beta» | you archived the production project | redo step 1 and check the `grep` line |
| No «نسخة تجريبية · TEST» on the home screen | you're on the live backend | that's expected for ÉLUE; for Beta, redo step 1 |
| Changes from the admin don't show in the live app | not deployed yet | step 3a |
| «… · error: …» under the logo (Beta only) | the product list didn't load | send Claude that line |
| Upload refused: build number already used | number not raised | step 0 |
| iPhone: black screen right after the splash | no window was made (iOS 27 scene start-up) | Console app → the simulator/phone → search `ELUE:`. Normal: «ELUE: window made by …». If that line is missing, send Claude the `ELUE:` lines |
