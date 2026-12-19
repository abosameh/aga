package com.abosameh.cameraupload

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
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
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : ComponentActivity() {

    private lateinit var preview: ImageView
    private lateinit var fileNameEdit: EditText
    private lateinit var statusText: TextView
    private lateinit var tokenEdit: EditText
    private lateinit var ownerEdit: EditText
    private lateinit var repoEdit: EditText
    private lateinit var branchEdit: EditText
    private lateinit var folderEdit: EditText
    private lateinit var uploadBtn: Button

    private var pendingFile: File? = null

    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        if (success && pendingFile != null) {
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
        uploadBtn = findViewById(R.id.btnUpload)

        loadSettings()

        findViewById<Button>(R.id.btnCapture).setOnClickListener {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                launchCamera()
            } else {
                requestCamera.launch(Manifest.permission.CAMERA)
            }
        }

        uploadBtn.setOnClickListener { upload() }

        findViewById<Button>(R.id.btnSaveSettings).setOnClickListener {
            saveSettings()
            setStatus("✅ تم حفظ الإعدادات")
        }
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

    private fun uploadToGitHub(file: File, name: String, token: String): String {
        val owner = ownerEdit.text.toString().trim().ifEmpty { "abosameh" }
        val repo = repoEdit.text.toString().trim().ifEmpty { "aga" }
        val branch = branchEdit.text.toString().trim().ifEmpty { "main" }
        val folder = folderEdit.text.toString().trim().trim('/')
        val path = (if (folder.isEmpty()) name else "$folder/$name")
            .split('/').joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
        val url = URL("https://api.github.com/repos/$owner/$repo/contents/$path")

        val bitmap = decodeScaled(file, 1920)
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
        val content = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)

        var existingSha: String? = null
        val (getCode, getBody) = httpRequest("GET", url, token, null)
        if (getCode == 200) {
            existingSha = JSONObject(getBody).optString("sha").ifEmpty { null }
        }

        val body = JSONObject()
            .put("message", "Add $name via Camera Upload app")
            .put("content", content)
            .put("branch", branch)
        if (!existingSha.isNullOrEmpty()) body.put("sha", existingSha)

        val (code, respBody) = httpRequest("PUT", url, token, body)
        if (code == 200 || code == 201) {
            val htmlUrl = JSONObject(respBody).optJSONObject("content")?.optString("html_url") ?: ""
            return "✅ تم الرفع بنجاح إلى $folder/$name\n$htmlUrl"
        }
        val msg = try { JSONObject(respBody).optString("message") } catch (_: Exception) { "" }
        return "❌ GitHub HTTP $code${if (msg.isNotEmpty()) ": $msg" else ""}"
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

    private fun sanitizeFileName(raw: String): String {
        var name = raw.trim().replace(Regex("[^A-Za-z0-9._-]"), "_").trimStart('.')
        name = name.replace(Regex("(?i)\\.(jpg|jpeg|png|webp|gif|bmp)$"), "")
        if (name.isBlank()) {
            name = "IMG_" + SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        }
        return "$name.jpg"
    }

    private fun prefs() = getSharedPreferences("settings", Context.MODE_PRIVATE)

    private fun loadSettings() {
        val p = prefs()
        val savedToken = p.getString("token", "")
        tokenEdit.setText(if (!savedToken.isNullOrEmpty()) savedToken else BuildConfig.GITHUB_TOKEN)
        ownerEdit.setText(p.getString("owner", "abosameh"))
        repoEdit.setText(p.getString("repo", "aga"))
        branchEdit.setText(p.getString("branch", "main"))
        folderEdit.setText(p.getString("folder", "pics"))
    }

    private fun saveSettings() {
        prefs().edit()
            .putString("token", tokenEdit.text.toString().trim())
            .putString("owner", ownerEdit.text.toString().trim())
            .putString("repo", repoEdit.text.toString().trim())
            .putString("branch", branchEdit.text.toString().trim())
            .putString("folder", folderEdit.text.toString().trim().trim('/'))
            .apply()
    }

    private fun setStatus(msg: String) {
        statusText.text = msg
    }
}
