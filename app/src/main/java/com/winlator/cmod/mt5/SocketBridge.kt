package com.winlator.cmod.mt5

import android.util.Log
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Talks to MetaTrader through its expert advisor, over a socket on the phone's own loopback.
 *
 * The terminal runs where the user put it — a Winlator installed separately on the phone — and
 * this app is only the screen. **This side listens** on `127.0.0.1:5500` and the expert connects
 * to it, because MetaTrader's socket API has no listen/accept in it: an expert can only open a
 * connection, never wait for one.
 *
 * A request is `key=value` lines ended by an empty line; an answer is one JSON document ended by
 * an empty line. The expert names the request it answers, so an answer can be matched to the
 * request that asked for it however long it took.
 */
class SocketBridge(private val listener: Listener) {
    interface Listener {
        /** What is true now, as one JSON document. */
        fun onLive(json: String)

        /** An answer to a request is ready, under the id the request was given. */
        fun onAnswer(id: String)

        /** The connection went away; [reason] is empty when this side closed it. */
        fun onClosed(reason: String)
    }

    private val executor = Executors.newSingleThreadExecutor { Thread(it, "SocketBridge") }
    private val running = AtomicBoolean(false)
    private val answers = ConcurrentHashMap<String, ByteArray>()
    private val next = AtomicLong(System.currentTimeMillis() / 1000 % 50_000_000)

    @Volatile private var server: ServerSocket? = null
    @Volatile private var socket: Socket? = null
    /** Whether a connection from the expert is open right now. */
    @Volatile var connected = false
        private set
    /** Whether any answer has come back from the expert at all. */
    @Volatile var answered = false
        private set
    /** Why this side stopped listening, when it could not. */
    @Volatile var problem = ""
        private set
    @Volatile private var writer: BufferedWriter? = null
    @Volatile private var reader: BufferedReader? = null

    /** Listens, and keeps listening while it is asked to. */
    fun open() {
        if (!running.compareAndSet(false, true)) return
        executor.execute { listen() }
    }

    fun close() {
        running.set(false)
        runCatching { socket?.close() }
        runCatching { server?.close() }
        executor.shutdownNow()
    }

    /**
     * Sends a request; returns the id the answer will come under, or an empty string when the
     * connection is not there.
     */
    fun post(text: String): String {
        val out = writer ?: return ""
        val id = "%08d".format(Locale.ROOT, next.incrementAndGet())
        return try {
            out.write("id=$id\n")
            out.write(text)
            out.write("\n\n")
            out.flush()
            id
        } catch (e: Exception) {
            Log.e(TAG, "Request not sent", e)
            ""
        }
    }

    /** An answer, once. */
    fun answer(id: String): ByteArray? = answers.remove(id)

    /** Asks for what is true now. */
    private fun poll() {
        val out = writer ?: return
        try {
            out.write("op=live\n\n")
            out.flush()
        } catch (e: Exception) {
            Log.e(TAG, "Live request not sent", e)
        }
    }

    /**
     * Waits for the expert. Every connection is served until it goes away, then this waits again:
     * the expert reconnects on its own, so a terminal that is restarted finds the app again.
     */
    private fun listen() {
        val opened = bind() ?: run {
            listener.onClosed(problem)
            return
        }
        server = opened
        Log.i(TAG, "Listening on $HOST:$PORT for the expert")
        while (running.get()) {
            val accepted = try {
                opened.accept()
            } catch (e: Exception) {
                if (!running.get()) break
                continue
            }
            try {
                accepted.tcpNoDelay = true
                connected = true
                socket = accepted
                writer = BufferedWriter(OutputStreamWriter(accepted.getOutputStream(), StandardCharsets.UTF_8))
                reader = BufferedReader(InputStreamReader(accepted.getInputStream(), StandardCharsets.UTF_8))
                serve()
            } catch (e: Exception) {
                Log.d(TAG, "The expert's connection ended: ${e.message}")
            } finally {
                runCatching { accepted.close() }
                connected = false
                socket = null
                writer = null
                reader = null
                Log.i(TAG, "The expert's connection ended")
            }
        }
        runCatching { opened.close() }
        server = null
    }

    /** Reads answers while it asks for what is true now, until the connection goes. */
    private fun serve() {
        val reading = Thread {
            while (running.get()) {
                val document = try { readDocument() } catch (e: Exception) { null }
                if (document == null) break
                dispatch(document)
            }
            listener.onClosed("")
        }
        reading.start()
        while (running.get()) {
            poll()
            Thread.sleep(LIVE_MS)
        }
    }

    /**
     * Opens the port. A port that was just used can still be held by the connection that used it,
     * so a refusal is tried again for a while rather than reported at once.
     */
    private fun bind(): ServerSocket? {
        val until = System.currentTimeMillis() + BIND_WAIT_MS
        while (running.get()) {
            try {
                return ServerSocket().apply {
                    reuseAddress = true
                    bind(InetSocketAddress(HOST, PORT), 1)
                    soTimeout = ACCEPT_TIMEOUT_MS
                }
            } catch (e: Exception) {
                Log.w(TAG, "Port $PORT is taken: ${e.message}")
                if (System.currentTimeMillis() > until) {
                    problem = "port $PORT is taken by something else: ${e.message}"
                    return null
                }
                Thread.sleep(BIND_RETRY_MS)
            }
        }
        problem = "stopped"
        return null
    }

    /** One JSON document: lines up to an empty one. */
    private fun readDocument(): String? {
        val inReader = reader ?: return null
        val text = StringBuilder()
        while (true) {
            val line = inReader.readLine() ?: return null
            if (line.isEmpty()) {
                if (text.isEmpty()) continue
                return text.toString()
            }
            text.append(line).append('\n')
        }
    }

    private fun dispatch(document: String) {
        answered = true
        val json = runCatching { JSONObject(document) }.getOrNull() ?: return
        val id = json.optString("id", "")
        if (id.isNotEmpty()) {
            answers[id] = document.toByteArray(StandardCharsets.UTF_8)
            listener.onAnswer(id)
            return
        }
        // No id: what is true now, which the page redraws from.
        if (json.has("n") && json.has("clock")) listener.onLive(document)
    }

    companion object {
        /** The port the app listens on; the expert connects to it. */
        const val PORT = 5500

        private const val TAG = "SocketBridge"
        private const val HOST = "127.0.0.1"
        private const val ACCEPT_TIMEOUT_MS = 500
        private const val BIND_WAIT_MS = 30_000L
        private const val BIND_RETRY_MS = 1_000L
        const val LIVE_MS = 250L
    }
}
