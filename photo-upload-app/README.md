# Camera Upload APK

Take a photo with the camera, rename it, and upload it straight to a folder in a GitHub repo (downscaled to max 1920px JPEG).

## Install
Copy `camera-upload.apk` to the phone and install it (allow install from unknown sources / Files).

## First run setup (in the app)
1. Create a GitHub fine-grained PAT: Settings → Developer settings → Fine-grained tokens, scoped to the `aga` repo with **Contents: Read and write**.
2. Paste it into Token; confirm Owner `abosameh`, Repo `aga`, Branch `main`, Folder `pics`; tap حفظ الإعدادات.
3. 📷 التقط صورة → rename the file → ☁️ رفع إلى GitHub.

The token is stored only on the phone (SharedPreferences). Re-uploading the same name updates the existing file.

## Rebuild
```bash
./gradlew assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk camera-upload.apk
```
