package com.orangesoundguild.tracker

import org.junit.Assert.*
import org.junit.Test

class ListeningClockTest {
    @Test fun countsOnlyForwardRealTime() {
        val c = ListeningClock(); c.read(0, 0, true); c.read(3000, 3000, true)
        assertEquals(3000L, c.listenedMs)
    }
    @Test fun seekNearEndCannotEarnTime() {
        val c = ListeningClock(); c.read(0, 0, true); c.read(3000, 190000, true)
        assertEquals(0L, c.listenedMs)
    }
    @Test fun pauseAndResumeDoNotBackfill() {
        val c = ListeningClock(); c.read(0, 0, true); c.read(3000, 3000, false); c.read(6000, 3000, true); c.read(9000, 6000, true)
        assertEquals(3000L, c.listenedMs)
    }
    @Test fun frozenClockAndBackwardSeekCountNothing() {
        val c = ListeningClock(); c.read(0, 10000, true); c.read(3000, 10000, true); c.read(6000, 0, true)
        assertEquals(0L, c.listenedMs)
    }
    @Test fun missedBackgroundReadNeverBackfills() {
        val c = ListeningClock(); c.read(0, 0, true); c.read(70000, 70000, true); c.read(73000, 73000, true)
        assertEquals(3000L, c.listenedMs)
    }
    @Test fun ticketResetDiscardsPreTicketListening() {
        val c = ListeningClock(); c.read(0, 0, true); c.read(3000, 3000, true); c.reset(); c.read(6000, 6000, true)
        assertEquals(0L, c.listenedMs)
    }
    @Test fun oneSelectionPerServiceAndStopRejectsLateReports() {
        TrackerState.clear()
        assertFalse(TrackerState.enabled)
        TrackerState.choose(RoomPlaylist("1", "First", "Room", 0, "youtube", "url"))
        TrackerState.choose(RoomPlaylist("2", "Second", "Room", 0, "youtube", "url"))
        assertEquals(1, TrackerState.picks().size)
        assertEquals("2", TrackerState.picks()["youtube"]!!.id)
        TrackerState.start(); val g = TrackerState.generation
        TrackerState.stop(); TrackerState.report("youtube", "late point", g)
        assertTrue(TrackerState.messages().isEmpty())
        assertFalse(TrackerState.enabled)
        TrackerState.clear()
    }
    @Test fun changingPlaylistInvalidatesInFlightTicket() {
        TrackerState.clear(); TrackerState.start(); val g = TrackerState.generation
        TrackerState.choose(RoomPlaylist("1", "First", "Room", 0, "spotify", "url"))
        assertNotEquals(g, TrackerState.generation)
        TrackerState.report("spotify", "old playlist point", g)
        assertFalse(TrackerState.messages().values.contains("old playlist point"))
        TrackerState.clear()
    }
}
