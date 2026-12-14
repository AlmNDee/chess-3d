# Chess 3D as a phone app

The game now has a native shell, so it can go to Google Play and the App Store.
The same web code runs inside a WebView (Capacitor 7). No game code was changed.

    android/            Android Studio project (applicationId com.dagoatt.chess3d)
    ios/                Xcode project (bundle id com.dagoatt.chess3d)
    assets/             icon and splash sources for `npx capacitor-assets generate`
    capacitor.config.json

## Everyday loop

    npm run app:sync      # build the web files for the app, copy them into android/ and ios/
    npm run app:android   # open the Android project in Android Studio
    npm run app:ios       # open the iOS project in Xcode (macOS only)

Run `app:sync` after every change to `src/`, `public/` or the HTML. It builds in
`app` mode: the website analytics beacon and the service worker stay out of the app.

## Google Play

1. Install Android Studio (it brings the SDK and a JDK).
2. `npm run app:sync && npx cap open android`.
3. In Android Studio: Build > Generate Signed Bundle / APK > Android App Bundle.
4. Make a new keystore the first time. Keep the `.jks` file and its passwords safe:
   Google Play needs the same key for every later update.
5. Build the release bundle: `android/app/build/outputs/bundle/release/app-release.aab`.
6. Play Console > create app > upload the `.aab` > fill in the store listing > send for review.

New app accounts must run a closed test with 12 testers for 14 days before a full release.

## App Store

Needs a Mac with Xcode. Capacitor iOS cannot be built on Linux or Windows.

1. `npm run app:sync && npx cap open ios`.
2. Select the App target > Signing & Capabilities > pick your team. Xcode makes the certificate.
3. Set the version and build number, then Product > Archive > Distribute App > App Store Connect.
4. App Store Connect > create the app record > upload screenshots > send for review.
5. First TestFlight build is usually processed in 10-30 minutes.

An Apple Developer account costs 99 USD a year. Google Play costs 25 USD once.

## What the store asks for

- Icon: 1024x1024 PNG, no transparency, no rounded corners. Regenerate from `assets/icon.png`
  with `npx capacitor-assets generate --android --ios`.
- Phone screenshots: at least 2, up to 8. Take them from the real app.
- Privacy: the app collects nothing and needs no network. Say that in the data-safety form.
- Age rating: no violence, no ads, no purchases. The "Every capture hits different" line is
  about the capture animation, not blood. Keep that in mind if a reviewer asks.
- Content: the "DaGoatt" credit is on the About screen, with the copyright line.
  The terms are in [LICENSE](LICENSE). There is no watermark on the board.
  The code also holds a hidden author mark (see `src/main.js`), so a copied build can be
  traced back to this game.

## Build settings

- App id `com.dagoatt.chess3d` is used by both stores. Change it in `capacitor.config.json`,
  `android/app/build.gradle` and the Xcode project if you want a different one. Do this
  before the first upload; the id cannot change later.
- Version: `versionCode` / `versionName` in `android/app/build.gradle`, and
  `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` in Xcode.
- Offline: the built files ship inside the app, so it plays with no network. The service
  worker is for the website only; the app build leaves it out.
