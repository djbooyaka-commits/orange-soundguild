# Orange Sound Guild (Android stream tracker)

Standalone member app, separate from Phone Remote (`android/`).

- **Test installs:** GitHub Actions → *Build Tracker test app* publishes `osg-tracker-test.apk` under Releases → **OSG Tracker (test)**.
- **Test key:** `signing/test-only.jks` signs only `com.orangesoundguild.tracker.test`. Never use it for the Google Play app (`com.orangesoundguild.tracker`); that upload key must stay out of the repository.
- **Connect:** the app opens `/connect-phone?challenge=…`; the site returns a 5-minute code to `osgtracker://connect`, and the app swaps it plus its private verifier for a member tracker key at `/api/public/web-tracker`.
