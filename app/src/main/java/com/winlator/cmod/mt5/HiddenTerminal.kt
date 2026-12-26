package com.winlator.cmod.mt5

import android.content.Context
import android.util.Log
import androidx.preference.PreferenceManager
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * MetaTrader, as the trading page sees it.
 *
 * The terminal is not this app's: it runs in a Winlator the user installed separately, and its
 * expert advisor listens on a socket of the phone's own loopback. This object is the app's end of
 * that socket — it starts nothing, opens no Wine, and keeps nothing of the account.
 */
@Suppress("StaticFieldLeak") // Only the application context is kept.
object HiddenTerminal {
    interface Listener {
        fun onState(json: String)
        fun onLive(json: String)
        fun onAnswer(id: String)
    }

    private const val TAG = "HiddenTerminal"
    /** How long to wait for the terminal's first word before saying it is not there. */
    private const val START_LIMIT_MS = 20_000L

    private enum class Phase { STOPPED, STARTING, RUNNING }

    // Everything below is changed on this one thread.
    private val worker = Executors.newSingleThreadScheduledExecutor { Thread(it, "HiddenTerminal") }
    @Volatile private var phase = Phase.STOPPED
    @Volatile private var bridge: SocketBridge? = null
    @Volatile private var problem = ""
    @Volatile var listener: Listener? = null
    private var startedAt = 0L
    private var watch: ScheduledFuture<*>? = null

    @JvmStatic
    val isActive: Boolean get() = phase != Phase.STOPPED

    /** Says what there is to connect to: one terminal, wherever it runs. */
    fun refresh(context: Context) {
        val app = context.applicationContext
        worker.execute { tell(app) }
    }

    fun state(context: Context): String = JSONObject()
        .put("phase", phase.name.lowercase())
        .put("terminals", JSONArray().put(JSONObject().put("key", REMOTE).put("name", "وینلیتور جدا").put("path", "")))
        .put("terminal", if (bridge != null) REMOTE else "")
        .put("login", "")
        .put("server", "")
        .put("problem", problem)
        .put("journal", JSONArray())
        .toString()

    private fun tell(context: Context) = listener?.onState(state(context))

    /** A request for the terminal; its answer comes back under the id this returns. */
    fun post(text: String): String = bridge?.takeIf { phase == Phase.RUNNING }?.post(text).orEmpty()

    fun answer(id: String): ByteArray? = bridge?.answer(id)

    /**
     * Opens the socket. [login] is not used: the terminal is already logged in where it runs, and
     * the app never holds an account it did not open.
     */
    fun start(context: Context, terminalKey: String, login: Login) {
        val app = context.applicationContext
        worker.execute {
            if (phase != Phase.STOPPED) return@execute
            problem = ""
            startedAt = System.currentTimeMillis()
            phase = Phase.STARTING
            val socket = SocketBridge(object : SocketBridge.Listener {
                override fun onLive(json: String) {
                    if (phase == Phase.STARTING) {
                        phase = Phase.RUNNING
                        tell(app)
                    }
                    listener?.onLive(json)
                }

                override fun onAnswer(id: String) = listener?.onAnswer(id)

                override fun onClosed(reason: String) = worker.execute { end(app, reason) }
            })
            bridge = socket
            tell(app)
            watch = worker.scheduleWithFixedDelay({ check(app) }, 1, 1, TimeUnit.SECONDS)
            socket.open()
        }
    }

    /** Once a second: whether the terminal has said anything at all yet. */
    private fun check(app: Context) {
        if (phase != Phase.STARTING) return
        if (System.currentTimeMillis() - startedAt > START_LIMIT_MS) {
            Log.d(TAG, "No answer from the terminal")
            end(app, "no_answer")
        }
    }

    fun stop(context: Context, done: () -> Unit = {}) {
        val app = context.applicationContext
        worker.execute {
            end(app, "")
            done()
        }
    }

    private fun end(app: Context, why: String) {
        watch?.cancel(false)
        watch = null
        bridge?.close()
        bridge = null
        phase = Phase.STOPPED
        problem = why
        tell(app)
    }

    private const val REMOTE = "remote"
}
