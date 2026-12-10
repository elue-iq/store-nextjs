# ÉLUE app (React Native + Expo)

The native ÉLUE app for iPhone and Android. It uses the website's own product data and rules
(`../lib`: products, prices, calories, delivery rules, the logo) and, from step 2, the same
AWS Amplify backend (accounts, orders, notifications). The website stays as it is.

## Try it on your iPhone (Expo Go)

1. Install **Expo Go** from the App Store on the iPhone.
2. On the Mac (same Wi-Fi as the iPhone):

   ```bash
   cd store-nextjs/native
   npm install
   npx expo start
   ```

3. Scan the QR code in the terminal with the iPhone camera. The app opens in Expo Go, and every
   change reloads by itself.

Expo Go shows the layout left-to-right in a few places (the tab order, the back button): it
ignores the app's right-to-left setting. The real app (TestFlight / App Store) is right-to-left
everywhere (`expo-localization` with `forcesRTL` in app.json).

## Done (step 1)

- Native tab bar: الرئيسية، النكهات، السلة، حسابي (with the cart count)
- Home, «النكهات», each product (photos → printed label, calories, nutrition facts, ingredients,
  what it contains), cart with quantities, total and the free delivery hint
- ÉLUE fonts (Cairo, Bodoni Moda), colours and logo; light haptics on taps

## Next

- Step 2: sign-in with WhatsApp (and the App Store reviewer login), placing the order, «طلباتي»,
  account deletion, native notifications (APNs), the team's prices / discounts / hidden products
- Step 3: Expo cloud builds → TestFlight and Google Play from GitHub

## Checks

```bash
npx tsc --noEmit
```
