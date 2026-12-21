package com.abosameh.cameraupload

import android.Manifest
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.View
import android.util.Base64
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val PATIENT_GROUPS = listOf("مجاني", "التأمين", "نفقة الدولة")
private val MEALS = listOf("فطار", "غداء", "عشاء")
private val PATIENT_DEPTS = listOf("اعتيادي", "درن و عالى", "صدر", "ضغط", "سكرى", "كبدى", "ت سكرى", "كلوي", "سوائل", "رايل", "رايل ت", "سهل البلع", "كلوي سكرى", "حمي", "شهور", "١ : ٢", "٢ : ٤", "٤ : ٨", "٨ : ١٢", "مراهق", "أخرى")
private val WORKER_DEPTS = listOf("أطباء", "تمريض", "عمال", "معمل", "بنك الدم", "كاتب استقبال", "تخدير", "ماكينة", "طوارئ", "صيدلي طوارئ", "صيانة", "أشعة", "عمال غاز")
private val DIALYSIS_ROWS = listOf("نفقة دولة", "تأمين صحي")
private val DIALYSIS_SHIFTS = listOf("الشفت الأول", "الشفت الثاني", "الشفت الثالث")
private val CATEGORY_DEPTS = listOf("بلهارسيا", "ناقلات", "ملاريا", "وحدات", "أشعة")
private val MILK_COLS = listOf("مغسلة", "تعقيم", "الأشعة", "الإجمالي")

private const val GEMINI_PROMPT = """You are a precise Arabic OCR & data-entry assistant for an Egyptian hospital daily meal form.
Read every handwritten and printed cell carefully. Cells often contain BOTH a numeral and a spelled-out Arabic word (e.g. "٦ ستة" -> "6", "٣٩ تسعة وثلاثون" -> "39"). Empty cells marked with "/" or "-" or blank must be "".
Return ONLY a valid JSON object (no markdown fences) matching this exact schema:
{
  "date": { "weekday": "الاثنين", "day": "17", "month": "9", "year": "2026" },
  "patients": {
    "مجاني": { "فطار": {}, "غداء": {}, "عشاء": {} },
    "التأمين": { "فطار": {}, "غداء": {}, "عشاء": {} },
    "نفقة الدولة": { "فطار": {}, "غداء": {}, "عشاء": {} }
  },
  "workers": { "فطار": {}, "غداء": {}, "عشاء": {} },
  "dialysis": {
    "نفقة دولة": { "الشفت الأول": "", "الشفت الثاني": "", "الشفت الثالث": "" },
    "تأمين صحي": { "الشفت الأول": "", "الشفت الثاني": "", "الشفت الثالث": "" }
  },
  "category": { "العدد": { "بلهارسيا": "", "ناقلات": "", "ملاريا": "", "وحدات": "", "أشعة": "" } },
  "milk": { "صف1": { "مغسلة": "", "تعقيم": "", "الأشعة": "", "الإجمالي": "" } },
  "notes": "",
  "committee": "",
  "uncertain": []
}
Patient department keys (21 per meal): ["اعتيادي","درن و عالى","صدر","ضغط","سكرى","كبدى","ت سكرى","كلوي","سوائل","رايل","رايل ت","سهل البلع","كلوي سكرى","حمي","شهور","١ : ٢","٢ : ٤","٤ : ٨","٨ : ١٢","مراهق","أخرى"]
Worker department keys (13 per meal): ["أطباء","تمريض","عمال","معمل","بنك الدم","كاتب استقبال","تخدير","ماكينة","طوارئ","صيدلي طوارئ","صيانة","أشعة","عمال غاز"]
Use Western ASCII digits ("0"-"9") for all numeric values, and omit or set "" for empty/slash cells. List uncertain dot-paths in "uncertain" if handwriting is ambiguous."""

class MainActivity : ComponentActivity() {

    private lateinit var preview: ImageView
    private lateinit var fileNameEdit: EditText
    private lateinit var statusText: TextView
    private lateinit var tokenEdit: EditText
    private lateinit var ownerEdit: EditText
    private lateinit var repoEdit: EditText
    private lateinit var branchEdit: EditText
    private lateinit var folderEdit: EditText
    private lateinit var geminiKeyEdit: EditText
    private lateinit var geminiModelEdit: EditText
    private lateinit var jsonFolderEdit: EditText
    private lateinit var jsonPreview: TextView
    private lateinit var jsonFileNameEdit: EditText
    private lateinit var uploadBtn: Button
    private lateinit var uploadJsonBtn: Button

    private var pendingFile: File? = null
    private var lastJson: String? = null

    private val pickImage = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) loadPickedImage(uri)
    }

    private val pickJson = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) loadPickedJson(uri)
    }

    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        if (success && pendingFile != null) {
            resetJson()
            val f = pendingFile!!
            preview.setImageBitmap(decodeScaled(f, 800))
            fileNameEdit.setText(f.name)
            uploadBtn.isEnabled = true
            setStatus("تم التقاط الصورة — عدّل الاسم ثم ارفع")
        } else {
            setStatus("تم إلغاء التصوير")
        }
    }

    private val requestCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) launchCamera() else setStatus("⚠️ إذن الكاميرا مطلوب لالتقاط الصورة")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        preview = findViewById(R.id.preview)
        fileNameEdit = findViewById(R.id.fileName)
        statusText = findViewById(R.id.status)
        tokenEdit = findViewById(R.id.token)
        ownerEdit = findViewById(R.id.owner)
        repoEdit = findViewById(R.id.repo)
        branchEdit = findViewById(R.id.branch)
        folderEdit = findViewById(R.id.folder)
        geminiKeyEdit = findViewById(R.id.geminiKey)
        geminiModelEdit = findViewById(R.id.geminiModel)
        jsonFolderEdit = findViewById(R.id.jsonFolder)
        jsonPreview = findViewById(R.id.jsonPreview)
        jsonFileNameEdit = findViewById(R.id.jsonFileName)
        uploadBtn = findViewById(R.id.btnUpload)
        uploadJsonBtn = findViewById(R.id.btnUploadJson)

        loadSettings()

        findViewById<Button>(R.id.btnCapture).setOnClickListener {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                launchCamera()
            } else {
                requestCamera.launch(Manifest.permission.CAMERA)
            }
        }

        jsonPreview.movementMethod = android.text.method.ScrollingMovementMethod.getInstance()

        findViewById<Button>(R.id.btnPickImage).setOnClickListener { pickImage.launch("image/*") }
        findViewById<Button>(R.id.btnPickJson).setOnClickListener { pickJson.launch(arrayOf("application/json", "text/plain")) }
        findViewById<Button>(R.id.btnExtract).setOnClickListener { extractWithGemini() }
        findViewById<Button>(R.id.btnSendGemini).setOnClickListener { sendToGeminiApp() }
        findViewById<Button>(R.id.btnPasteGemini).setOnClickListener { pasteGeminiReply() }
        uploadBtn.setOnClickListener { upload() }
        uploadJsonBtn.setOnClickListener { uploadJson() }

        findViewById<Button>(R.id.btnSaveSettings).setOnClickListener {
            saveSettings()
            setStatus("✅ تم حفظ الإعدادات")
        }

        val settingsBox = findViewById<View>(R.id.settingsBox)
        findViewById<Button>(R.id.btnToggleSettings).setOnClickListener {
            settingsBox.visibility = if (settingsBox.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        }

        findViewById<Button>(R.id.btnClearDirs).setOnClickListener { confirmClearDirs() }
    }

    private fun launchCamera() {
        val dir = File(cacheDir, "photos").apply { mkdirs() }
        val stamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val file = File(dir, "IMG_$stamp.jpg")
        pendingFile = file
        val uri: Uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        try {
            takePicture.launch(uri)
        } catch (e: Exception) {
            setStatus("❌ لا توجد كاميرا متاحة: ${e.message}")
        }
    }

    private fun upload() {
        val file = pendingFile
        if (file == null || !file.exists()) {
            setStatus("⚠️ التقط صورة أولاً")
            return
        }
        saveSettings()
        val token = tokenEdit.text.toString().trim()
        if (token.isEmpty()) {
            setStatus("⚠️ أدخل GitHub Token في الإعدادات")
            return
        }
        val name = sanitizeFileName(fileNameEdit.text.toString())
        fileNameEdit.setText(name)
        uploadBtn.isEnabled = false
        setStatus("جاري الرفع إلى GitHub...")
        Thread {
            try {
                val result = uploadToGitHub(file, name, token)
                runOnUiThread {
                    uploadBtn.isEnabled = true
                    setStatus(result)
                }
            } catch (e: Exception) {
                runOnUiThread {
                    uploadBtn.isEnabled = true
                    setStatus("❌ فشل الرفع: ${e.message}")
                }
            }
        }.start()
    }

    private fun jpegBytes(file: File): ByteArray {
        val bitmap = decodeScaled(file, 1920)
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
        return out.toByteArray()
    }

    private fun putGitHubFile(relativePath: String, contentBase64: String, message: String, token: String): Pair<Int, String> {
        val owner = ownerEdit.text.toString().trim().ifEmpty { "abosameh" }
        val repo = repoEdit.text.toString().trim().ifEmpty { "aga" }
        val branch = branchEdit.text.toString().trim().ifEmpty { "main" }
        val path = relativePath.split('/').joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
        val url = URL("https://api.github.com/repos/$owner/$repo/contents/$path")
        var existingSha: String? = null
        val (getCode, getBody) = httpRequest("GET", url, token, null)
        if (getCode == 200) {
            existingSha = JSONObject(getBody).optString("sha").ifEmpty { null }
        }
        val body = JSONObject()
            .put("message", message)
            .put("content", contentBase64)
            .put("branch", branch)
        if (!existingSha.isNullOrEmpty()) body.put("sha", existingSha)
        return httpRequest("PUT", url, token, body)
    }

    private fun uploadToGitHub(file: File, name: String, token: String): String {
        val folder = folderEdit.text.toString().trim().trim('/')
        val relPath = if (folder.isEmpty()) name else "$folder/$name"
        val content = Base64.encodeToString(jpegBytes(file), Base64.NO_WRAP)
        val (code, respBody) = putGitHubFile(relPath, content, "Add $name via Camera Upload app", token)
        if (code == 200 || code == 201) {
            val htmlUrl = JSONObject(respBody).optJSONObject("content")?.optString("html_url") ?: ""
            return "✅ تم رفع الصورة بنجاح إلى $relPath\n$htmlUrl"
        }
        val msg = try { JSONObject(respBody).optString("message") } catch (_: Exception) { "" }
        return "❌ GitHub HTTP $code${if (msg.isNotEmpty()) ": $msg" else ""}"
    }

    private fun uploadJson() {
        val json = lastJson
        if (json.isNullOrEmpty()) {
            setStatus("⚠️ استخرج البيانات بـ Gemini أولاً")
            return
        }
        saveSettings()
        val token = tokenEdit.text.toString().trim()
        if (token.isEmpty()) {
            setStatus("⚠️ أدخل GitHub Token في الإعدادات")
            return
        }
        val jsonName = sanitizeBaseName(jsonFileNameEdit.text.toString()) + ".json"
        jsonFileNameEdit.setText(jsonName)
        val jsonFolder = jsonFolderEdit.text.toString().trim().trim('/').ifEmpty { "json" }
        uploadJsonBtn.isEnabled = false
        setStatus("جاري رفع JSON إلى GitHub...")
        Thread {
            try {
                val content = Base64.encodeToString(json.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                val (code, respBody) = putGitHubFile("$jsonFolder/$jsonName", content, "Add $jsonName via Camera Upload app", token)
                runOnUiThread {
                    uploadJsonBtn.isEnabled = true
                    setStatus(if (code == 200 || code == 201) "✅ تم رفع JSON إلى $jsonFolder/$jsonName" else "❌ GitHub HTTP $code: ${try { JSONObject(respBody).optString("message") } catch (_: Exception) { "" }}")
                }
            } catch (e: Exception) {
                runOnUiThread {
                    uploadJsonBtn.isEnabled = true
                    setStatus("❌ فشل رفع JSON: ${e.message}")
                }
            }
        }.start()
    }

    private fun extractWithGemini() {
        val file = pendingFile
        if (file == null || !file.exists()) {
            setStatus("⚠️ التقط صورة أولاً")
            return
        }
        saveSettings()
        val apiKey = geminiKeyEdit.text.toString().trim()
        if (apiKey.isEmpty()) {
            setStatus("⚠️ أدخل Gemini API Key في الإعدادات")
            return
        }
        val model = geminiModelEdit.text.toString().trim().ifEmpty { "gemini-2.5-flash" }
        setStatus("جاري الاستخراج بـ Gemini...")
        Thread {
            try {
                val normalized = callGemini(file, apiKey, model)
                runOnUiThread {
                    lastJson = normalized
                    jsonPreview.text = normalized
                    jsonPreview.requestLayout()
                    jsonFileNameEdit.setText(sanitizeBaseName(fileNameEdit.text.toString()) + ".json")
                    uploadJsonBtn.isEnabled = true
                    setStatus("✅ تم الاستخراج — راجع JSON ثم ارفعه")
                }
            } catch (e: Exception) {
                runOnUiThread { setStatus("❌ فشل الاستخراج: ${e.message}") }
            }
        }.start()
    }

    private fun callGemini(file: File, apiKey: String, model: String): String {
        val img64 = Base64.encodeToString(jpegBytes(file), Base64.NO_WRAP)
        val parts = org.json.JSONArray()
            .put(JSONObject().put("text", GEMINI_PROMPT))
            .put(JSONObject().put("inline_data", JSONObject().put("mime_type", "image/jpeg").put("data", img64)))
        val body = JSONObject()
            .put("contents", org.json.JSONArray().put(JSONObject().put("parts", parts)))
            .put("generationConfig", JSONObject().put("temperature", 0).put("responseMimeType", "application/json"))
        val url = URL("https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=${URLEncoder.encode(apiKey, "UTF-8")}")
        val conn = url.openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.setRequestProperty("Content-Type", "application/json")
        conn.connectTimeout = 30000
        conn.readTimeout = 120000
        conn.doOutput = true
        conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val respText = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        if (code !in 200..299) {
            val detail = try { JSONObject(respText).optJSONObject("error")?.optString("message") ?: respText.take(300) } catch (_: Exception) { respText.take(300) }
            throw IllegalStateException("Gemini HTTP $code: $detail")
        }
        val partsArr = JSONObject(respText).optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts")
        val sb = StringBuilder()
        if (partsArr != null) {
            for (i in 0 until partsArr.length()) sb.append(partsArr.optJSONObject(i)?.optString("text") ?: "")
        }
        val rawText = sb.toString().trim()
        if (rawText.isEmpty()) throw IllegalStateException("استجابة فارغة من Gemini")
        return normalizeStructuredData(JSONObject(repairJson(rawText))).toString(2)
    }

    private fun repairJson(text: String): String {
        var s = text.trim()
        s = s.replace(Regex("^```(?:json)?\\s*", RegexOption.IGNORE_CASE), "").replace(Regex("\\s*```$"), "").trim()
        val first = s.indexOf('{')
        val last = s.lastIndexOf('}')
        if (first >= 0 && last > first) s = s.substring(first, last + 1)
        var openBrace = 0
        var openBracket = 0
        for (ch in s) {
            when (ch) {
                '{' -> openBrace++
                '}' -> openBrace--
                '[' -> openBracket++
                ']' -> openBracket--
            }
        }
        while (openBracket > 0) { s += "]"; openBracket-- }
        while (openBrace > 0) { s += "}"; openBrace-- }
        return s
    }

    private fun normalizeDigitsStr(s: String): String = s.map { c ->
        when {
            c in '٠'..'٩' -> ('0' + (c - '٠')).toString()
            c in '۰'..'۹' -> ('0' + (c - '۰')).toString()
            else -> c.toString()
        }
    }.joinToString("")

    private fun cleanNumericCell(value: Any?): String {
        if (value == null || value === JSONObject.NULL) return ""
        val t = normalizeDigitsStr(value.toString()).trim()
        if (t.isEmpty() || t.matches(Regex("[/\\\\\\-—–._]+"))) return ""
        return Regex("-?\\d+(\\.\\d+)?").find(t)?.value ?: ""
    }

    private fun mealMap(src: JSONObject?, depts: List<String>): JSONObject {
        val m = JSONObject()
        depts.forEach { d ->
            val v = cleanNumericCell(src?.opt(d))
            if (v.isNotEmpty()) m.put(d, v)
        }
        return m
    }

    private fun normalizeStructuredData(raw: JSONObject): JSONObject {
        val out = JSONObject()
        val dateRaw = raw.optJSONObject("date")
        out.put("date", JSONObject()
            .put("weekday", (dateRaw?.optString("weekday") ?: "").trim())
            .put("day", cleanNumericCell(dateRaw?.opt("day")))
            .put("month", cleanNumericCell(dateRaw?.opt("month")))
            .put("year", cleanNumericCell(dateRaw?.opt("year"))))
        val patients = JSONObject()
        for (g in PATIENT_GROUPS) {
            val gObj = JSONObject()
            for (m in MEALS) {
                gObj.put(m, mealMap(raw.optJSONObject("patients")?.optJSONObject(g)?.optJSONObject(m), PATIENT_DEPTS))
            }
            patients.put(g, gObj)
        }
        out.put("patients", patients)
        val workers = JSONObject()
        for (m in MEALS) {
            workers.put(m, mealMap(raw.optJSONObject("workers")?.optJSONObject(m), WORKER_DEPTS))
        }
        out.put("workers", workers)
        val dialysis = JSONObject()
        for (r in DIALYSIS_ROWS) {
            val shifts = JSONObject()
            for (s in DIALYSIS_SHIFTS) {
                val v = cleanNumericCell(raw.optJSONObject("dialysis")?.optJSONObject(r)?.opt(s))
                if (v.isNotEmpty()) shifts.put(s, v)
            }
            dialysis.put(r, shifts)
        }
        out.put("dialysis", dialysis)
        out.put("category", JSONObject().put("العدد", mealMap(raw.optJSONObject("category")?.optJSONObject("العدد"), CATEGORY_DEPTS)))
        out.put("milk", JSONObject().put("صف1", mealMap(raw.optJSONObject("milk")?.optJSONObject("صف1"), MILK_COLS)))
        out.put("notes", (raw.optString("notes") ?: "").trim())
        out.put("committee", (raw.optString("committee") ?: "").trim())
        val uncertain = org.json.JSONArray()
        raw.optJSONArray("uncertain")?.let { arr ->
            for (i in 0 until arr.length()) uncertain.put(arr.optString(i))
        }
        out.put("uncertain", uncertain)
        return out
    }

    private fun httpRequest(method: String, url: URL, token: String, body: JSONObject?): Pair<Int, String> {
        val conn = url.openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.setRequestProperty("Authorization", "Bearer $token")
        conn.setRequestProperty("Accept", "application/vnd.github+json")
        conn.setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
        conn.setRequestProperty("User-Agent", "CameraUploadAndroid")
        conn.connectTimeout = 30000
        conn.readTimeout = 120000
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        return code to text
    }

    private fun decodeScaled(file: File, maxDim: Int): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        var sample = 1
        val largest = maxOf(bounds.outWidth, bounds.outHeight)
        while (largest / (sample * 2) >= maxDim && sample < 64) sample *= 2
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        val bmp = BitmapFactory.decodeFile(file.absolutePath, opts)
            ?: throw IllegalStateException("تعذر قراءة الصورة")
        val w = bmp.width
        val h = bmp.height
        val m = maxOf(w, h)
        if (m <= maxDim) return bmp
        val scale = maxDim.toFloat() / m
        return Bitmap.createScaledBitmap(bmp, (w * scale).toInt().coerceAtLeast(1), (h * scale).toInt().coerceAtLeast(1), true)
    }

    private fun sanitizeBaseName(raw: String): String {
        var name = raw.trim().replace(Regex("[^A-Za-z0-9._-]"), "_").trimStart('.')
        name = name.replace(Regex("(?i)\\.(jpg|jpeg|png|webp|gif|bmp|json)$"), "")
        if (name.isBlank()) {
            name = "IMG_" + SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        }
        return name
    }

    private fun sanitizeFileName(raw: String): String = sanitizeBaseName(raw) + ".jpg"

    private fun prefs() = getSharedPreferences("settings", Context.MODE_PRIVATE)

    private fun loadSettings() {
        val p = prefs()
        val savedToken = p.getString("token", "")
        tokenEdit.setText(if (!savedToken.isNullOrEmpty()) savedToken else BuildConfig.GITHUB_TOKEN)
        ownerEdit.setText(p.getString("owner", "abosameh"))
        repoEdit.setText(p.getString("repo", "aga"))
        branchEdit.setText(p.getString("branch", "main"))
        folderEdit.setText(p.getString("folder", "pics"))
        val savedGemini = p.getString("geminiKey", "")
        geminiKeyEdit.setText(if (!savedGemini.isNullOrEmpty()) savedGemini else BuildConfig.GEMINI_API_KEY)
        geminiModelEdit.setText(p.getString("geminiModel", "gemini-2.5-flash"))
        jsonFolderEdit.setText(p.getString("jsonFolder", "json"))
    }

    private fun saveSettings() {
        prefs().edit()
            .putString("token", tokenEdit.text.toString().trim())
            .putString("owner", ownerEdit.text.toString().trim())
            .putString("repo", repoEdit.text.toString().trim())
            .putString("branch", branchEdit.text.toString().trim())
            .putString("folder", folderEdit.text.toString().trim().trim('/'))
            .putString("geminiKey", geminiKeyEdit.text.toString().trim())
            .putString("geminiModel", geminiModelEdit.text.toString().trim())
            .putString("jsonFolder", jsonFolderEdit.text.toString().trim().trim('/'))
            .apply()
    }

    private fun resetJson() {
        lastJson = null
        jsonPreview.text = ""
        jsonFileNameEdit.setText("")
        uploadJsonBtn.isEnabled = false
    }

    private fun displayName(uri: Uri): String? {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) return c.getString(0)
        }
        return null
    }

    private fun loadPickedImage(uri: Uri) {
        try {
            val name = displayName(uri)?.takeIf { it.isNotBlank() }
                ?: ("IMG_" + SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date()) + ".jpg")
            val safeName = name.replace(Regex("[^A-Za-z0-9._-]"), "_")
            val dir = File(cacheDir, "photos").apply { mkdirs() }
            val file = File(dir, safeName)
            contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(file).use { out -> input.copyTo(out) }
            } ?: throw IllegalStateException("تعذر قراءة الصورة المختارة")
            pendingFile = file
            resetJson()
            preview.setImageBitmap(decodeScaled(file, 800))
            fileNameEdit.setText(safeName)
            uploadBtn.isEnabled = true
            setStatus("تم اختيار صورة من الهاتف — عدّل الاسم ثم استخرج أو ارفع")
        } catch (e: Exception) {
            setStatus("❌ تعذر تحميل الصورة المختارة: ${e.message}")
        }
    }

    private fun loadPickedJson(uri: Uri) {
        try {
            val text = contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                ?: throw IllegalStateException("تعذر قراءة الملف المختار")
            val normalized = normalizeStructuredData(JSONObject(repairJson(text))).toString(2)
            lastJson = normalized
            jsonPreview.text = normalized
            jsonPreview.scrollTo(0, 0)
            val original = displayName(uri) ?: "extracted.json"
            fileNameEdit.setText(original.removeSuffix(".json"))
            jsonFileNameEdit.setText(sanitizeBaseName(original) + ".json")
            uploadJsonBtn.isEnabled = true
            setStatus("✅ تم تحميل JSON المختار وتنظيفه — عدّل الاسم ثم ارفعه")
        } catch (e: Exception) {
            setStatus("❌ تعذر قراءة ملف JSON: ${e.message}")
        }
    }

    private fun sendToGeminiApp() {
        val file = pendingFile
        if (file == null || !file.exists()) {
            setStatus("⚠️ التقط أو اختر صورة أولاً")
            return
        }
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("Gemini prompt", GEMINI_PROMPT))
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "image/*"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, "البرومبت الكامل منسوخ في الحافظة: الصقه هنا أولاً ثم أرسل")
            clipData = ClipData.newUri(contentResolver, "meal-form", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivity(Intent.createChooser(intent, "إرسال إلى Gemini"))
            setStatus("في Gemini: الصق البرومبت من الحافظة مع الصورة ثم أرسل، انسخ الرد وارجع واضغط «لصق رد Gemini»")
        } catch (e: Exception) {
            setStatus("❌ تعذر فتح تطبيق Gemini: ${e.message}")
        }
    }

    private fun pasteGeminiReply() {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val text = cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()
        if (text.isNullOrBlank()) {
            setStatus("⚠️ الحافظة فارغة — انسخ رد Gemini أولاً")
            return
        }
        try {
            val normalized = normalizeStructuredData(JSONObject(repairJson(text))).toString(2)
            lastJson = normalized
            jsonPreview.text = normalized
            jsonPreview.scrollTo(0, 0)
            jsonFileNameEdit.setText(sanitizeBaseName(fileNameEdit.text.toString()) + ".json")
            uploadJsonBtn.isEnabled = true
            setStatus("✅ تم تحويل رد Gemini إلى JSON — راجعه ثم ارفع JSON")
        } catch (e: Exception) {
            setStatus("❌ تعذر قراءة الرد كـ JSON: ${e.message} — تأكد من نسخ رد Gemini كاملاً")
        }
    }

    private fun githubContentsUrl(owner: String, repo: String, relativePath: String): URL {
        val path = relativePath.split('/').joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
        return URL("https://api.github.com/repos/$owner/$repo/contents/$path")
    }

    private fun confirmClearDirs() {
        saveSettings()
        if (tokenEdit.text.toString().trim().isEmpty()) {
            setStatus("⚠️ أدخل GitHub Token في الإعدادات")
            return
        }
        AlertDialog.Builder(this)
            .setTitle("تأكيد الحذف")
            .setMessage("سيتم حذف جميع الصور من مجلد pics وجميع ملفات JSON من مجلد json في المستودع. (يمكن الاسترجاع لاحقاً من سجل Git.) متأكد؟")
            .setPositiveButton("حذف") { _, _ -> doClearDirs() }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun doClearDirs() {
        val token = tokenEdit.text.toString().trim()
        val owner = ownerEdit.text.toString().trim().ifEmpty { "abosameh" }
        val repo = repoEdit.text.toString().trim().ifEmpty { "aga" }
        val branch = branchEdit.text.toString().trim().ifEmpty { "main" }
        val picsFolder = folderEdit.text.toString().trim().trim('/').ifEmpty { "pics" }
        val jsonFolder = jsonFolderEdit.text.toString().trim().trim('/').ifEmpty { "json" }
        val clearBtn = findViewById<Button>(R.id.btnClearDirs)
        clearBtn.isEnabled = false
        setStatus("جاري حذف محتويات المجلدات...")
        Thread {
            var imgDeleted = 0
            var jsonDeleted = 0
            var failed = 0
            fun listDir(dir: String): List<JSONObject> {
                val url = URL(githubContentsUrl(owner, repo, dir).toString() + "?ref=" + URLEncoder.encode(branch, "UTF-8"))
                val (code, body) = httpRequest("GET", url, token, null)
                if (code != 200) return emptyList()
                val arr = try { org.json.JSONArray(body) } catch (_: Exception) { return emptyList() }
                val out = mutableListOf<JSONObject>()
                for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { out.add(it) }
                return out
            }
            fun deleteFile(dir: String, item: JSONObject): Boolean {
                val name = item.optString("name")
                val sha = item.optString("sha")
                if (name.isEmpty() || sha.isEmpty()) return false
                val url = githubContentsUrl(owner, repo, "$dir/$name")
                val body = JSONObject()
                    .put("message", "Delete $dir/$name via Camera Upload app")
                    .put("sha", sha)
                    .put("branch", branch)
                val (code, _) = httpRequest("DELETE", url, token, body)
                return code == 200
            }
            val imgExts = listOf(".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif")
            for (item in listDir(picsFolder)) {
                if (item.optString("type") != "file") continue
                val name = item.optString("name")
                if (!imgExts.any { name.lowercase().endsWith(it) }) continue
                if (deleteFile(picsFolder, item)) imgDeleted++ else failed++
                val doneImg = imgDeleted
                runOnUiThread { setStatus("جاري حذف الصور... تم حذف $doneImg") }
            }
            for (item in listDir(jsonFolder)) {
                if (item.optString("type") != "file") continue
                if (!item.optString("name").lowercase().endsWith(".json")) continue
                if (deleteFile(jsonFolder, item)) jsonDeleted++ else failed++
                val doneJson = jsonDeleted
                runOnUiThread { setStatus("جاري حذف ملفات JSON... تم حذف $doneJson") }
            }
            runOnUiThread {
                clearBtn.isEnabled = true
                setStatus("✅ تم حذف $imgDeleted صورة و $jsonDeleted ملف JSON" + if (failed > 0) " — فشل حذف $failed ملف" else "")
            }
        }.start()
    }

    private fun setStatus(msg: String) {
        statusText.text = msg
    }
}
