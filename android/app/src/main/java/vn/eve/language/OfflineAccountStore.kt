package vn.eve.language

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class OfflineAccountStore(context: Context) {
    private val preferences = context.getSharedPreferences("eve_encrypted_session", Context.MODE_PRIVATE)
    private val alias = "eve.supabase.session.v1"

    private fun key(): SecretKey {
        val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keys.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
            generateKey()
        }
    }

    @Synchronized
    fun read(): String {
        val saved = preferences.getString("session", null) ?: return ""
        return try {
            val (iv, ciphertext) = saved.split(".", limit = 2).map { Base64.decode(it, Base64.NO_WRAP) }
            Cipher.getInstance("AES/GCM/NoPadding").run {
                init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
                doFinal(ciphertext).toString(Charsets.UTF_8)
            }
        } catch (_: Exception) {
            preferences.edit().remove("session").commit()
            ""
        }
    }

    @Synchronized
    fun write(session: String) {
        val edit = preferences.edit()
        if (session.isEmpty()) {
            edit.remove("session")
        } else {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val ciphertext = cipher.doFinal(session.toByteArray(Charsets.UTF_8))
            edit.putString("session", listOf(cipher.iv, ciphertext).joinToString(".") {
                Base64.encodeToString(it, Base64.NO_WRAP)
            })
        }
        check(edit.commit())
    }
}
