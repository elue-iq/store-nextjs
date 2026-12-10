# ÉLUE app (React Native + Expo)

The real iPhone / Android app. Same backend, rules and texts as the website (`../lib` is shared).

## Two apps
| | App Store | TestFlight |
|---|---|---|
| Name | ÉLUE | ÉLUE Beta |
| Bundle | com.elueiq.app | com.elueiq.app.beta |
| Backend | live (elue-iq.com) | test site |
| Build profile | `production` | `beta` |

Expo Go always uses the test backend.

## Try it (Expo Go)
```
cd ~/DEV/store-nextjs && git pull
cd native && npm install && npx expo start
```
Notifications need a real build (not Expo Go).

## Build and send to Apple (once per release)
```
npm install -g eas-cli
cd ~/DEV/store-nextjs/native
eas login                     # Expo account (free)
eas build -p ios --profile beta --auto-submit         # → TestFlight «ÉLUE Beta»
eas build -p ios --profile production --auto-submit   # → App Store Connect «ÉLUE»
```
The first time, EAS asks to sign in to Apple and creates the certificates and the push key
setup itself. Before each new upload, raise `ios.buildNumber` in app.json.

## What's in it
Products, flavors, product pages, cart; sign-in with the WhatsApp code; checkout (saved
address, Baghdad delivery period, server price, cash on delivery); my orders with status;
order notifications (opt-in, APNs `apns:<token>`); account deletion; privacy policy.

## Apple notes
- Reviewer login: 0700 000 2026, code 7473 (no WhatsApp sent; its orders are test orders).
- No tracking: orders from the app are never sent to Meta (`ELUEApp/` user agent).
- Notifications are asked only after an order or from حسابي, with no reward (4.5.4, 3.2.2).
- Account deletion in حسابي (5.1.1(v)). No user reviews shown in the app (1.2 not needed).
