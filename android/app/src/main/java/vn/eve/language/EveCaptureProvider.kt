package vn.eve.language

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/**
 * Minimal, locked-down ContentProvider scoped strictly to temporary camera captures
 * inside cacheDir/eve_captures/ so ACTION_IMAGE_CAPTURE works without external libraries
 * or broad storage permissions.
 */
class EveCaptureProvider : ContentProvider() {
    companion object {
        const val AUTHORITY = "vn.eve.language.capture"
        private const val SUBDIR = "eve_captures"
        private val NAME_PATTERN = Regex("^[a-zA-Z0-9_-]{1,64}\\.jpg$")

        fun captureDir(context: Context): File = File(context.cacheDir, SUBDIR).apply { mkdirs() }

        fun createCaptureFile(context: Context): Pair<File, Uri> {
            val dir = captureDir(context)
            // Keep cache tidy by pruning old temporary photos.
            dir.listFiles()?.sortedByDescending { it.lastModified() }?.drop(5)?.forEach { it.delete() }
            val file = File(dir, "card_${System.currentTimeMillis()}.jpg")
            file.createNewFile()
            val uri = Uri.Builder()
                .scheme("content")
                .authority(AUTHORITY)
                .appendPath(file.name)
                .build()
            return file to uri
        }
    }

    override fun onCreate(): Boolean = true

    private fun resolveFile(uri: Uri): File {
        val ctx = context ?: throw FileNotFoundException("Context unavailable")
        val name = uri.lastPathSegment ?: throw FileNotFoundException("Missing file name")
        if (!NAME_PATTERN.matches(name)) throw FileNotFoundException("Invalid capture file name")
        val dir = captureDir(ctx).canonicalFile
        val target = File(dir, name).canonicalFile
        if (target.parentFile != dir) throw FileNotFoundException("Path outside capture directory")
        return target
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val file = resolveFile(uri)
        val pfdMode = ParcelFileDescriptor.parseMode(mode)
        return ParcelFileDescriptor.open(file, pfdMode)
    }

    override fun getType(uri: Uri): String = "image/jpeg"

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?,
    ): Cursor {
        val file = resolveFile(uri)
        val cols = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val cursor = MatrixCursor(cols, 1)
        val row = Array<Any?>(cols.size) { index ->
            when (cols[index]) {
                OpenableColumns.DISPLAY_NAME -> file.name
                OpenableColumns.SIZE -> file.length()
                else -> null
            }
        }
        cursor.addRow(row)
        return cursor
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
