package com.winlator.cmod.mt5

import android.util.Log
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.InetSocketAddress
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
 * this app is only the screen. It connects to `127.0.0.1:5500`, sends each request as
 * `key=value` lines ended by an empty line, and reads one JSON document per answer, ended by an
 * empty line. The expert names the request it answers, so an answer can be matched to the request
 * that asked for it however long it took.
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

    @Volatile private var socket: Socket? = null
    @Volatile private var writer: BufferedWriter? = null
    @Volatile private var reader: BufferedReader? = null

    /** Connects, and keeps connecting while it is asked to. */
    fun open() {
        if (!running.compareAndSet(false, true)) return
        executor.execute { connect() }
    }

    fun close() {
        running.set(false)
        runCatching { socket?.close() }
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

    private fun connect() {
        while (running.get()) {
            try {
                val opened = Socket()
                opened.connect(InetSocketAddress(HOST, PORT), CONNECT_TIMEOUT_MS)
                opened.tcpNoDelay = true
                socket = opened
                writer = BufferedWriter(OutputStreamWriter(opened.getOutputStream(), StandardCharsets.UTF_8))
                reader = BufferedReader(InputStreamReader(opened.getInputStream(), StandardCharsets.UTF_8))
                serve()
            } catch (e: Exception) {
                Log.d(TAG, "Not connected: ${e.message}")
            } finally {
                runCatching { socket?.close() }
                socket = null
                writer = null
                reader = null
            }
            if (!running.get()) return
            Thread.sleep(RETRY_MS)
        }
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

    private companion object {
        const val TAG = "SocketBridge"
        const val HOST = "127.0.0.1"
        const val PORT = 5500
        const val CONNECT_TIMEOUT_MS = 3_000
        const val RETRY_MS = 1_500L
        const val LIVE_MS = 250L
    }
}
