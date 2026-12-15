package com.cognitiveguard

import android.app.Activity
import android.app.AppOpsManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.FileProvider
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

internal object ReportAuthorization {
    private val generation = AtomicLong()
    @Synchronized fun invalidate() { generation.incrementAndGet() }
    @Synchronized
    fun <T> withVerifiedGeneration(context: Context, permit: String, operation: () -> T): T {
        verify(context, permit)
        return operation().also { verify(context, permit) }
    }
    fun authorise(context: Context): String {
        val permit = generation.get().toString()
        verify(context, permit)
        return permit
    }

    fun checkGeneration(permit: String) {
        if (permit != generation.get().toString()) throw CancellationException("The report snapshot expired.")
    }

    fun verify(context: Context, permit: String) {
        val active = generation.get().toString()
        val ops = context.getSystemService(AppOpsManager::class.java)
        val uid = android.os.Process.myUid()
        @Suppress("DEPRECATION")
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, context.packageName)
        else ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, context.packageName)
        if (mode != AppOpsManager.MODE_ALLOWED)
            throw UsageAccessException("USAGE_ACCESS_REQUIRED")
        if (permit != active || active != generation.get().toString())
            throw CancellationException("The report snapshot expired.")
    }
}

class DigitalReportPackage : ReactPackage {
    @Suppress("OVERRIDE_DEPRECATION")
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(DigitalReportModule(reactContext))
    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class ReportFileProvider : FileProvider()

class DigitalReportModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private data class Draft(val id: String, val permit: String, val file: File)
    private data class PendingSave(val draft: Draft, val promise: Promise)
    private data class Job(val cancelled: AtomicBoolean = AtomicBoolean())
    private val preferences = appSettings(context)
    private val drafts = File(context.cacheDir, "report-drafts")
    private val sharing = File(context.cacheDir, "report-sharing")
    private val worker = Executors.newSingleThreadExecutor()
    private val job = AtomicReference<Job?>()
    private val draft = AtomicReference<Draft?>()
    private val save = AtomicReference<PendingSave?>()
    private val externalBusy = AtomicBoolean()
    private val cleanup = Handler(Looper.getMainLooper())

    private val picker = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != SAVE_REQUEST) return
            val pending = save.get() ?: return
            val destination = data?.data
            if (resultCode != Activity.RESULT_OK || destination == null) {
                finishSave(pending)
                pending.promise.resolve("cancelled")
                return
            }
            local(pending.promise) {
                try {
                    require(destination.scheme == "content")
                    val verify = { ReportAuthorization.verify(reactApplicationContext, pending.draft.permit) }
                    verify()
                    val output = reactApplicationContext.contentResolver.openOutputStream(destination, "w")
                        ?: error("The selected location is unavailable.")
                    output.use { stream -> copy(pending.draft.file, stream, verify) }
                    "saved"
                } finally {
                    finishSave(pending)
                }
            }
        }
    }

    init {
        context.addActivityEventListener(picker)
        worker.execute {
            drafts.listFiles()?.filter(::isReportFile)?.forEach { it.delete() }
            cleanSharing()
        }
    }

    override fun getName(): String = "DigitalReportModule"

    override fun invalidate() {
        reactApplicationContext.removeActivityEventListener(picker)
        job.get()?.cancelled?.set(true)
        save.getAndSet(null)?.promise?.resolve("cancelled")
        draft.getAndSet(null)?.let { runCatching { worker.execute { it.file.delete() } } }
        worker.shutdown()
        super.invalidate()
    }

    @ReactMethod
    fun authorise(promise: Promise) = local(promise) { ReportAuthorization.authorise(reactApplicationContext) }

    @ReactMethod
    fun recheck(permit: String, promise: Promise) = local(promise) {
        ReportAuthorization.verify(reactApplicationContext, permit)
        true
    }

    @ReactMethod
    fun getTheme(promise: Promise) = local(promise) { preferences.getString("report_theme", "emerald") }

    @ReactMethod
    fun getAppAnonymisation(promise: Promise) = local(promise) {
        preferences.getBoolean("report_anonymise_apps", false)
    }

    @ReactMethod
    fun saveAppAnonymisation(value: Boolean, promise: Promise) = local(promise) {
        check(preferences.edit().putBoolean("report_anonymise_apps", value).commit())
        value
    }

    @ReactMethod
    fun saveTheme(value: String, promise: Promise) = local(promise) {
        val theme = value.takeIf { it in ReportLimits.themeIds } ?: "emerald"
        check(preferences.edit().putString("report_theme", theme).commit())
        theme
    }

    @ReactMethod
    fun generate(model: String, permit: String, promise: Promise) {
        val request = Job()
        if (!job.compareAndSet(null, request)) {
            promise.reject("REPORT_BUSY", "A report is being generated.")
            return
        }
        local(promise, onRejected = { job.compareAndSet(request, null) }) {
            val id = UUID.randomUUID().toString()
            val file = File(drafts, "$id.pdf")
            val verify = {
                if (request.cancelled.get()) throw CancellationException("Report generation cancelled.")
                ReportAuthorization.verify(reactApplicationContext, permit)
            }
            var nextAccessCheck = 0L
            val verifyDuringRender: () -> Unit = {
                if (request.cancelled.get()) throw CancellationException("Report generation cancelled.")
                ReportAuthorization.checkGeneration(permit)
                val now = android.os.SystemClock.elapsedRealtime()
                if (now >= nextAccessCheck) {
                    ReportAuthorization.verify(reactApplicationContext, permit)
                    nextAccessCheck = now + 100L
                }
            }
            val started = android.os.SystemClock.elapsedRealtime()
            var keep = false
            try {
                verify()
                check(drafts.isDirectory || drafts.mkdirs())
                val pages = file.outputStream().buffered().use { output ->
                    ReportPdfRenderer.render(reactApplicationContext, model, output, verifyDuringRender)
                }
                verify()
                val published = Draft(id, permit, file)
                val old = draft.getAndSet(published)
                if (old != null && save.get()?.draft != old) old.file.delete()
                try { verify() } catch (error: Exception) {
                    draft.compareAndSet(published, null)
                    throw error
                }
                val result = Arguments.createMap().apply {
                    putString("id", id)
                    putInt("pages", pages)
                    putDouble("bytes", file.length().toDouble())
                    putDouble("durationMs", (android.os.SystemClock.elapsedRealtime() - started).toDouble())
                }
                keep = true
                result
            } finally {
                if (!keep) {
                    draft.get()?.takeIf { it.id == id }?.let { draft.compareAndSet(it, null) }
                    file.delete()
                }
                job.compareAndSet(request, null)
            }
        }
    }

    @ReactMethod
    fun cancel() { job.get()?.cancelled?.set(true) }

    @ReactMethod
    fun discard(id: String) {
        val item = draft.get()?.takeIf { it.id == id } ?: return
        if (draft.compareAndSet(item, null) && save.get()?.draft != item)
            runCatching { worker.execute { item.file.delete() } }
    }

    @ReactMethod
    fun savePdf(id: String, promise: Promise) {
        if (!externalBusy.compareAndSet(false, true)) {
            promise.reject("REPORT_BUSY", "Finish the current PDF action first.")
            return
        }
        UiThreadUtil.runOnUiThread {
            var operation: PendingSave? = null
            try {
                val item = checkedDraft(id)
                val activity = reactApplicationContext.currentActivity ?: error("Open CognitiveGuard to save the report.")
                val pending = PendingSave(item, promise)
                operation = pending
                save.set(pending)
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/pdf"
                    putExtra(Intent.EXTRA_TITLE, "CognitiveGuard-report.pdf")
                    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                }
                activity.startActivityForResult(intent, SAVE_REQUEST)
            } catch (failure: Exception) {
                operation?.let(::finishSave)
                externalBusy.set(false)
                reject(promise, failure)
            }
        }
    }

    @ReactMethod
    fun openPdf(id: String, promise: Promise) = externalPdf(id, false, promise)

    @ReactMethod
    fun sharePdf(id: String, promise: Promise) = externalPdf(id, true, promise)

    private fun externalPdf(id: String, share: Boolean, promise: Promise) {
        if (!externalBusy.compareAndSet(false, true)) {
            promise.reject("REPORT_BUSY", "Finish the current PDF action first.")
            return
        }
        try {
            worker.execute {
                var copyFile: File? = null
                try {
                    val item = checkedDraft(id)
                    cleanSharing()
                    check(sharing.isDirectory || sharing.mkdirs())
                    check((sharing.listFiles()?.count(::isReportFile) ?: 0) < 12) { "Recent reports are still available to other apps. Try saving instead." }
                    val exported = File(sharing, "${UUID.randomUUID()}.pdf")
                    copyFile = exported
                    val verify = { ReportAuthorization.verify(reactApplicationContext, item.permit) }
                    exported.outputStream().buffered().use { copy(item.file, it, verify) }
                    val context = reactApplicationContext
                    val uri = FileProvider.getUriForFile(context, "${context.packageName}.report-files", exported)
                    val action = if (share) Intent(Intent.ACTION_SEND).apply {
                        type = "application/pdf"
                        putExtra(Intent.EXTRA_STREAM, uri)
                    } else Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf")
                    action.clipData = ClipData.newRawUri("CognitiveGuard report", uri)
                    action.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    UiThreadUtil.runOnUiThread {
                        try {
                            verify()
                            val activity = context.currentActivity ?: error("Open CognitiveGuard to use this PDF.")
                            activity.startActivity(if (share) Intent.createChooser(action, "Share CognitiveGuard PDF") else action)
                            cleanup.postDelayed({ runCatching { worker.execute { cleanSharing() } } }, ReportLimits.shareLifetimeMs)
                            promise.resolve("opened")
                        } catch (failure: Exception) {
                            runCatching { worker.execute { exported.delete() } }
                            reject(promise, failure)
                        } finally {
                            externalBusy.set(false)
                        }
                    }
                } catch (failure: Exception) {
                    copyFile?.delete()
                    externalBusy.set(false)
                    reject(promise, failure)
                }
            }
        } catch (failure: RejectedExecutionException) {
            externalBusy.set(false)
            reject(promise, failure)
        }
    }

    private fun checkedDraft(id: String): Draft {
        require(ReportLimits.fileId.matches(id))
        val item = draft.get()?.takeIf { it.id == id && it.file.isFile }
            ?: throw CancellationException("Generate a new PDF before exporting.")
        ReportAuthorization.verify(reactApplicationContext, item.permit)
        return item
    }

    private fun finishSave(pending: PendingSave) {
        save.compareAndSet(pending, null)
        externalBusy.set(false)
        if (draft.get() != pending.draft)
            runCatching { worker.execute { pending.draft.file.delete() } }
    }

    private fun isReportFile(file: File): Boolean =
        file.isFile && file.extension == "pdf" && ReportLimits.fileId.matches(file.nameWithoutExtension)

    private fun cleanSharing() {
        val now = System.currentTimeMillis()
        sharing.listFiles()?.filter { isReportFile(it) && ReportLimits.expired(now, it.lastModified()) }?.forEach {
            val context = reactApplicationContext
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.report-files", it)
            context.revokeUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            it.delete()
        }
    }

    private fun copy(from: File, output: OutputStream, check: () -> Unit) {
        from.inputStream().buffered().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                check()
                val size = input.read(buffer)
                if (size < 0) break
                output.write(buffer, 0, size)
            }
            check()
        }
    }

    private fun local(promise: Promise, onRejected: () -> Unit = {}, operation: () -> Any?) {
        try {
            worker.execute {
                try { promise.resolve(operation()) }
                catch (failure: Exception) { reject(promise, failure) }
                catch (_: OutOfMemoryError) {
                    promise.reject("REPORT_MEMORY", "The PDF exceeded available memory. Choose fewer sections or a shorter period.")
                }
            }
        } catch (failure: RejectedExecutionException) {
            onRejected()
            reject(promise, failure)
        }
    }

    private fun reject(promise: Promise, failure: Exception) {
        when (failure) {
            is UsageAccessException -> promise.reject(failure.code, "Usage Access is required for this report.")
            is CancellationException -> promise.reject("REPORT_CANCELLED", failure.message)
            is ActivityNotFoundException -> promise.reject("REPORT_NO_APP", "There is no compatible app for this PDF action.")
            is java.io.IOException -> promise.reject("REPORT_IO", "The PDF could not be written. Check available storage and try again.")
            is IllegalArgumentException -> promise.reject("REPORT_INVALID", failure.message ?: "The report format is invalid.")
            else -> promise.reject("REPORT_ERROR", "This PDF action could not be completed.")
        }
    }

    companion object { private const val SAVE_REQUEST = 1161 }
}
