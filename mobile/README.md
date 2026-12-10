# ÉLUE iPhone app (App Store)

A native shell (Capacitor 9) that opens https://elue-iq.com full screen, with the phone's own
notifications (APNs). The site itself is the app: changes to the site show in the app at once,
with no new App Store version.

- Two apps from one project (build setting `ELUE_SITE` → Info.plist `ELUESite`):

  | Scheme | Builds | App | Opens |
  |---|---|---|---|
  | **App** | Run = Debug, Archive = Release | ÉLUE `com.elueiq.app` (App Store) | elue-iq.com |
  | **ELUE Beta** | Run = Debug, Archive = Beta | ÉLUE Beta `com.elueiq.app.beta` (TestFlight, team only) | the test site |

  Run from Xcode (Debug) is always ÉLUE Beta on the test site. The server sends notifications to
  `com.elueiq.app` from the live site and to `com.elueiq.app.beta` from the test site.
- iPhone only · portrait · Arabic
- No internet: `www/offline.html` (copied to `ios/App/App/public/`)
- The site knows it runs here from `window.Capacitor` and the user agent `ELUEApp/1`
  (lib/native-push.ts). Notifications: the token is saved as `apns:<token>`; the server sends
  through Apple with the Amplify secret `APNS_KEY` (amplify/functions/place-order/apns.ts).

## Build and upload (on the Mac, Xcode 26 or later)

1. Xcode → **Clone Git Repository** → `elue-iq/store-nextjs`, then open
   `mobile/ios/App/App.xcodeproj` (nothing to install: the Capacitor packages are in `ios/vendor`).
   The team (P7QC45R9LQ) is already set.
2. Choose the scheme (**App** for the App Store, **ELUE Beta** for the team) → **Product → Archive**
   → **Distribute App → App Store Connect → Upload**.
3. Automatic: Xcode → **Integrate → Create Workflow** (Xcode Cloud): ELUE Beta on every push to
   `dev`, App on every push to `amplify`, both to TestFlight.

Next version: raise **Version** (or **Build**) in the App target's General tab before Archive.

## Updating Capacitor (for the developer)

`npm install` here (Node 24), then copy `node_modules/@capacitor/ios` to `ios/vendor/capacitor-ios`
and `node_modules/@capacitor/push-notifications/ios/Sources` to `ios/vendor/push-notifications/ios/`.
`ios/App/CapApp-SPM/Package.swift` points at `ios/vendor`, so don't let `cap sync` rewrite it.
