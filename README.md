# Noor- (نور القرآن الكريم)
Complete application to deal with Al-Quran: the Mushaf, mutashabihat, tafsir,
asbab al-nuzul, duas, adhkar and memorization drills. One Expo (React Native)
codebase in `noor-app/` ships the web PWA and the Android and iOS apps.

Live: https://noor-quran.elwazir.org/ (also GitHub Pages at https://anubisland.github.io/Noor-/)

## Run locally

```bash
cd noor-app
npm ci --legacy-peer-deps
npm run web        # dev server in the browser
npm run android    # or: npm run ios
```

Type-check with `npx tsc --noEmit`.

## Build

- Web: `cd noor-app && npx expo export -p web` (output in `noor-app/dist`).
  `BASE_PATH=/` builds for a root domain; the default base path is `/Noor-`
  for GitHub Pages. `public/index.html` is the HTML template (lang, meta, Open Graph).
- Android: `.github/workflows/build-android.yml` builds a signed release APK on
  every push to `main` and attaches it to the GitHub release `v<package version>`.
  Needs secrets `RELEASE_KEYSTORE_BASE64`, `RELEASE_KEYSTORE_PASSWORD`,
  `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD`.
- iOS: `.github/workflows/build-ios.yml` archives, signs and uploads to
  TestFlight. Needs secrets `BUILD_CERTIFICATE_BASE64`, `P12_PASSWORD`,
  `PROVISIONING_PROFILE_BASE64`, `APP_STORE_CONNECT_API_KEY_BASE64`,
  `APP_STORE_CONNECT_API_KEY_ID`, `APP_STORE_CONNECT_API_ISSUER_ID`.

## Deploy

- noor-quran.elwazir.org: run `scripts/deploy_elwazir.sh` (builds with
  `BASE_PATH=/` and rsyncs to the server).
- GitHub Pages (`/Noor-/`): `.github/workflows/deploy-pwa.yml` on push to `main`.

Native apps fetch the large on-demand tafsir files from
`https://noor-quran.elwazir.org/tafsir/`, so keep that site deployed.
