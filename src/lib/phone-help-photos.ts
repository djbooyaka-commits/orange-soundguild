import playProtect1 from "@/assets/phone-help/Play_Protect_1.png.asset.json";
import playProtect2 from "@/assets/phone-help/Play_Protect_2.png.asset.json";
import playProtect3 from "@/assets/phone-help/Play_Protect_3.png.asset.json";
import playProtect4 from "@/assets/phone-help/Play_Protect_4.png.asset.json";
import playProtect5 from "@/assets/phone-help/Play_Protect_5.png.asset.json";
import restricted1 from "@/assets/phone-help/Restricted_Setting_1.png.asset.json";
import restricted2 from "@/assets/phone-help/Restricted_Setting_2.png.asset.json";
import restricted3 from "@/assets/phone-help/Restricted_Setting_3.png.asset.json";
import restricted4 from "@/assets/phone-help/Restricted_Setting_4.png.asset.json";
import restricted5 from "@/assets/phone-help/Restricted_Setting_5.png.asset.json";
import restricted6 from "@/assets/phone-help/Restricted_Setting_6.png.asset.json";
import restricted7 from "@/assets/phone-help/Restricted_Setting_7.png.asset.json";
import restricted8 from "@/assets/phone-help/Restricted_Setting_8.png.asset.json";
import restricted9 from "@/assets/phone-help/Restricted_Setting_9.png.asset.json";
import restricted10 from "@/assets/phone-help/Restricted_Setting_10.png.asset.json";
import restricted11 from "@/assets/phone-help/Restricted_Setting_11.png.asset.json";
import restricted12 from "@/assets/phone-help/Restricted_Setting_12.png.asset.json";

export type HelpPhoto = { src: string; caption: string };

export const PLAY_PROTECT_PHOTOS: HelpPhoto[] = [
  { src: playProtect1.url, caption: "1. Open Play Store" },
  { src: playProtect2.url, caption: "2. Tap your profile icon" },
  { src: playProtect3.url, caption: "3. Tap Play Protect" },
  { src: playProtect4.url, caption: "4. Tap the Settings gear" },
  { src: playProtect5.url, caption: "5. Turn off scanning for the install, then turn back on" },
];

export const RESTRICTED_SETTING_PHOTOS: HelpPhoto[] = [
  { src: restricted1.url, caption: "1. Tap Open Android Settings" },
  { src: restricted2.url, caption: "2. Tap Orange Sound Guild" },
  { src: restricted3.url, caption: "3. Tap Allow notification access" },
  { src: restricted4.url, caption: "4. Tap OK on Restricted setting" },
  { src: restricted5.url, caption: "5. Long-press the app icon, then tap App Info" },
  { src: restricted6.url, caption: "6. Tap the three dots" },
  { src: restricted7.url, caption: "7. Tap Unlock restricted settings" },
  { src: restricted8.url, caption: "8. Restricted settings allowed" },
  { src: restricted9.url, caption: "9. Go back and tap Allow notification access" },
  { src: restricted10.url, caption: "10. Tap Allow" },
  { src: restricted11.url, caption: "11. Notification access is on" },
  { src: restricted12.url, caption: "12. Allow notifications, pick a playlist and track" },
];