# ÉLUE iPhone app (App Store)

A native shell (Capacitor 9) that opens https://elue-iq.com full screen, with the phone's own
notifications (APNs). The site itself is the app: changes to the site show in the app at once,
with no new App Store version.

- Bundle id: `com.elueiq.app` · name: ÉLUE · iPhone only · portrait · Arabic
- No internet: `www/offline.html` (copied to `ios/App/App/public/`)
- The site knows it runs here from `window.Capacitor` and the user agent `ELUEApp/1`
  (lib/native-push.ts). Notifications: the token is saved as `apns:<token>`; the server sends
  through Apple with the Amplify secret `APNS_KEY` (amplify/functions/place-order/apns.ts).

## Build and upload (on the Mac, Xcode 26 or later)

1. Open `mobile/ios/App/App.xcodeproj` in Xcode (nothing to install first: the Capacitor packages
   are in `ios/vendor`).
2. Click **App** (blue icon, top left) → **Signing & Capabilities** → **Team**: choose your team.
3. Menu **Product → Archive**. When it finishes, **Distribute App → App Store Connect → Upload**.

Next version: raise **Version** (or **Build**) in the App target's General tab before Archive.

## Updating Capacitor (for the developer)

`npm install` here (Node 24), then copy `node_modules/@capacitor/ios` to `ios/vendor/capacitor-ios`
and `node_modules/@capacitor/push-notifications/ios/Sources` to `ios/vendor/push-notifications/ios/`.
`ios/App/CapApp-SPM/Package.swift` points at `ios/vendor`, so don't let `cap sync` rewrite it.
