# Camera Upload APK

Take a photo with the camera, rename it, extract its data with Gemini, and upload the photo and/or the extracted JSON to a GitHub repo.

## Install
Copy `camera-upload.apk` to the phone and install it (allow install from unknown sources / Files).

## First run setup (in the app)
1. GitHub fine-grained PAT: Settings → Developer settings → Fine-grained tokens, scoped to the `aga` repo with **Contents: Read and write**. Paste it into Token.
2. Gemini API key (free from Google AI Studio: https://aistudio.google.com/apikey) into **Gemini API Key**. Default model `gemini-2.5-flash`.
3. Confirm Owner `abosameh`, Repo `aga`, Branch `main`, Folder `pics`, JSON Folder `json`; tap حفظ الإعدادات.
   (Both keys can also be baked in at build time via `local.properties`: `github.token=...` and `gemini.api.key=...` — that file is gitignored.)

## Flow
1. 📷 التقط صورة — or 🖼️ اختر صورة من الهاتف to use an existing gallery photo → rename the file. 📄 اختر JSON من الهاتف loads an existing JSON file, normalizes it, and enables direct JSON upload.
2. 🤖 استخراج بـ Gemini — sends the photo to the Gemini API with the same prompt/schema as `ocr.html`, repairs + normalizes the JSON (Arabic digits, spelled numbers, empty-cell cleanup), and shows it for review.
3. ☁️ رفع الصورة uploads `<name>.jpg` to `pics/`; ☁️ رفع JSON uploads the normalized JSON to `json/` under the editable **اسم ملف JSON** field (prefilled from the photo/original file name, `.json` ensured).

On the hosted ocr.html page, the **📄 ملفات JSON** box lists `json/` via the GitHub API — click a file to fill the tables (this also works for JSON files pushed by any means).

The settings section (repo/Gemini keys) is hidden behind the ⚙️ toggle. 🗑️ حذف محتويات pics و json deletes all images in `pics/` and all `.json` files in `json/` from the repo after confirmation (manifest/.gitkeep kept).

**Gemini app handoff (no API key/quota):** 🔗 إرسال إلى تطبيق Gemini copies the full prompt to the clipboard and shares the photo into the Gemini app (its share sheet drops long shared text) — paste the prompt there with the photo and send; after it replies, copy the reply, return, and tap 📋 لصق رد Gemini to repair/normalize it and upload as JSON. (The Gemini app itself cannot be embedded or read programmatically — Android sandboxing allows only this share-then-paste flow.)

## Rebuild
```bash
./gradlew assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk camera-upload.apk
```
