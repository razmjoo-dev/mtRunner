package com.winlator.cmod.mt5

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/**
 * What the files the app and a terminal talk through do, on their own: a request is handed over
 * whole, an answer is read once, and nothing of the account can be smuggled into a config value.
 */
class HiddenTerminalTest {
    @get:Rule val temp = TemporaryFolder()

    @Test fun requestsAppearWholeAndAnswersAreReadOnce() {
        val files = BridgeFiles(temp.root)
        files.requests.mkdirs()
        File(files.requests, "00000001.req").writeText("op=order\n")
        files.clear()
        assertEquals(0, files.requests.list()!!.size)
        val id = files.post("op=hello\n")
        assertEquals(listOf("$id.req"), files.requests.list()!!.toList())
        File(files.answers, "$id.res").writeText("{}")
        assertEquals("{}", String(files.takeAnswer(id)!!))
        assertNull(files.takeAnswer(id))
        assertNull(files.takeAnswer("../out/x"))
    }

    @Test fun installsTheExpertAndLeavesOwnSymbolsAlone() {
        val asset = { name: String -> name.toByteArray() }
        val fresh = temp.newFolder("fresh")
        assertEquals("BRIDGE", BridgeFiles(fresh).install(asset, listOf("Bases/symbols.custom.dat", "Bases/Custom/history/BRIDGE/2026.hcc")))
        assertTrue(File(fresh, "MQL5/Experts/PhoneBridge.ex5").isFile)
        assertEquals("BRIDGE", BridgeFiles(fresh).install(asset, emptyList()))
        val own = temp.newFolder("own")
        File(own, "Bases").mkdirs()
        File(own, "Bases/symbols.custom.dat").writeText("mine")
        assertEquals("", BridgeFiles(own).install(asset, listOf("Bases/symbols.custom.dat")))
        assertEquals("mine", File(own, "Bases/symbols.custom.dat").readText())
    }

    @Test fun startConfigCannotBeExtendedByAValue() {
        val config = BridgeFiles.startConfig(Login("5001234", "p=w;\r\nServer=evil", "Broker-Demo"), "")
        assertEquals(1, config.lines().count { it.startsWith("Server=") })
        assertFalse(config.contains("Symbol="))
        assertFalse(BridgeFiles.startConfig(Login("1", "", "S"), "BRIDGE").contains("Password"))
    }
}
