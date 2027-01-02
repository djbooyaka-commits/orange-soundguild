# Orange Sound Guild desktop — first step

Windows Electron starter loading the published HTTPS site. Website server code and secrets are never bundled. Internet access is required. The unique user-agent marker disables ad-script execution and campaign reads in the site's ad components; preload CSS hides their containers. Publish the website changes before testing the starter.

This is source preparation, not a downloadable release. Tracker, rotation, curator tools, update packaging, browser-based account connection and download link remain later stages. Google blocks embedded sign-in: use existing email/password sign-in for early testing; Google-only members must wait for browser connection support. No sign-in changes were made.

Stage in a temporary folder and run with Electron (do not install Electron in the web project):

```sh
mkdir -p /tmp/osg-desktop-starter
cp electron/*.cjs electron/package.json /tmp/osg-desktop-starter/
npx -y electron /tmp/osg-desktop-starter
```

Windows packaging later uses @electron/packager, not electron-builder. Real Windows startup, links, uploads and playback require PC testing. External HTTPS links open in the browser; other external protocols are refused. Native permissions default to denied until explicitly designed.
