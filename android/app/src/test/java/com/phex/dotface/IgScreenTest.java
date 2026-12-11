package com.phex.dotface;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

/**
 * IgScreen on lines as text recognition gives them, placed as on Phex's
 * Infinite Galaxy screenshots (2316 x 1080, 2026-12-10): Mail with a
 * signup thread, its top, an Assignment thread with Phex's own posts, the
 * main screen, the Alliance page.
 */
public class IgScreenTest {
    private static IgScreen.Line ln(String text, int l, int t, int r, int b) { return new IgScreen.Line(text, l, t, r, b); }
    private static IgScreen screen(IgScreen.Line... lines) { return new IgScreen(Arrays.asList(lines), 2316, 1080); }

    // The message area of Mail on that phone: right of the thread list, above "Tap to chat".
    private static final int X0 = 700, Y0 = 140, X1 = 2075, Y1 = 830;

    /** The active signup thread, scrolled down: posts with times between them, a Copy pop-up, avatar badges. */
    private static IgScreen signups() {
        return screen(
                ln("Commander", 290, 88, 460, 118), ln("System", 592, 88, 702, 118), ln("Alliance", 866, 88, 975, 118),
                ln("SS_Passive_1300_S...", 390, 335, 680, 365), ln("KANDOR: 44", 390, 382, 555, 412), ln("09-03 06:45", 390, 428, 532, 456),
                ln("SS_Active_1300_03...", 390, 485, 680, 515), ln("NxTxC: 97m", 390, 532, 545, 562), ln("09-03 06:03", 390, 578, 532, 606),
                ln("Mandalore", 905, 148, 1035, 172), ln("3", 768, 240, 790, 268), ln("210m! (2x)", 918, 205, 1068, 238),
                ln("09-03 05:35", 1300, 290, 1480, 320),
                ln("Анестетик", 905, 325, 1032, 355), ln("124м!", 920, 385, 1003, 418),
                ln("женька-бендерTNR", 905, 505, 1130, 535), ln("55,5!", 919, 565, 992, 598),
                ln("09-03 06:03", 1300, 650, 1480, 680),
                ln("NxTxC", 905, 685, 980, 715), ln("5", 775, 775, 795, 800), ln("97m", 919, 745, 982, 778),
                ln("Tap to chat", 762, 855, 918, 885), ln("Send", 1918, 855, 1982, 885));
    }

    @Test public void postsPairNamesWithTheTextUnderThem() {
        List<IgScreen.Post> p = signups().posts(X0, Y0, X1, Y1);
        assertEquals(4, p.size());
        assertEquals("Mandalore", p.get(0).name.text);
        assertEquals("210m! (2x)", p.get(0).body.text);
        assertEquals("Анестетик", p.get(1).name.text);
        assertEquals("124м!", p.get(1).body.text);
        assertEquals("женька-бендерTNR", p.get(2).name.text);
        assertEquals("NxTxC", p.get(3).name.text);
        assertEquals("97m", p.get(3).body.text);
    }

    @Test public void timesAndTheListAreNotPosts() {
        for (IgScreen.Post p : signups().posts(X0, Y0, X1, Y1)) {
            assertFalse(p.name.text, p.name.text.startsWith("09-03"));
            assertFalse(p.name.text, p.name.text.startsWith("SS_"));
        }
    }

    @Test public void passiveNumbersAreOneCharacterPosts() {
        IgScreen s = screen(
                ln("Chat SS_Passive_1300_Sep03", 920, 155, 1342, 186),
                ln("HowIndyAyer", 905, 275, 1068, 305), ln("1", 919, 335, 940, 365),
                ln("PancerWafel", 905, 455, 1065, 485), ln("2", 919, 515, 940, 545),
                ln("MaStEr_JoDa", 905, 635, 1082, 665), ln("3", 919, 695, 940, 725));
        List<IgScreen.Post> p = s.posts(X0, Y0, X1, Y1);
        assertEquals(3, p.size());
        assertEquals("1", p.get(0).body.text);
        assertEquals("MaStEr_JoDa", p.get(2).name.text);
        assertTrue(s.showsChat("SS_Passive_1300_Sep03"));
        assertFalse(s.showsChat("SS_Passive_1300_03Sep"));
    }

    @Test public void theTopIsSystemsInvite() {
        IgScreen top = screen(
                ln("力_Lumi,GalaxyDragon,-BloodLust- to join the Group", 920, 160, 1628, 192),
                ln("Chat SS_Active_1300_03Sep", 920, 195, 1325, 226),
                ln("ave IMPERATOR", 905, 313, 1108, 345), ln("67", 919, 375, 957, 405),
                ln("Всплеск", 905, 495, 1006, 525), ln("92!", 919, 555, 964, 588),
                ln("Nades", 905, 675, 984, 705), ln("96!", 919, 735, 964, 768));
        assertTrue(top.atTop());
        assertFalse(signups().atTop());
        assertTrue(top.showsChat("SS_Active_1300_03Sep"));
        List<IgScreen.Post> p = top.posts(X0, Y0, X1, Y1);
        assertEquals(3, p.size());
        assertEquals("aveimperator|67", p.get(0).key());
    }

    @Test public void systemsLongMessageIsNotAPost() {
        IgScreen s = screen(
                ln("09-02 13:17", 1300, 160, 1480, 192),
                ln("System", 905, 198, 1002, 228),
                ln("†REvilZ†DeBene has invited Silence /", 920, 258, 1452, 290),
                ln("嘿聲,Rick Sanchez,ACAね,Sand,Uther,NxTxC,OYJ初段", 920, 292, 1632, 324),
                ln(",Agronom,Jurii,Overkill Wolf,ToF:-),Mandalore X,威武", 920, 326, 1620, 358),
                ln("SHAKAN,Theodin,DarkVN,женька-бендерTNR,DeBene", 920, 360, 1628, 392));
        assertTrue(s.posts(X0, Y0, X1, Y1).isEmpty());
        assertTrue(s.atTop());
    }

    @Test public void ownPostsOnTheRightTakeTheWholeText() {
        IgScreen s = screen(
                ln("mi,GalaxyDragon,-BloodLust- to join the Group Chat", 920, 155, 1628, 186),
                ln("SS_Active_Assignment", 920, 190, 1232, 220),
                ln("†REvilZ†DeBene", 1640, 305, 1870, 337),
                ln("Koveras and Casjopea", 1138, 368, 1600, 400),
                ln(": Guardians of 9103. Teleport next to the outpost a", 1138, 402, 1846, 434),
                ln("nd protect the outpost.", 1138, 436, 1461, 468),
                ln("†REvilZ†DeBene", 1640, 551, 1870, 583),
                ln("Sebastian.S and ave IMPERATOR: Guard", 1138, 614, 1855, 646),
                ln("ians of 9032. Teleport next to the outpost and prot", 1138, 648, 1846, 680),
                ln("ect the outpost.", 1138, 682, 1360, 714),
                ln("†REvilZ†DeBene", 1640, 797, 1870, 829));
        List<IgScreen.Post> p = s.posts(X0, Y0, X1, Y1);
        assertEquals(2, p.size());
        assertEquals("Koveras and Casjopea", p.get(0).body.text);
        assertEquals("Sebastian.S and ave IMPERATOR: Guard", p.get(1).body.text);
    }

    @Test public void threadRowsMatchCutNames() {
        IgScreen s = signups();
        IgScreen.Line row = s.thread("SS_Active_1300_03Sep", 700);
        assertNotNull(row);
        assertEquals(485, row.t);
        assertNull(s.thread("SS_Active_Assignment_1300_03Sep", 700));
        assertNotNull(s.thread("SS_Passive_1300_Sep03", 700));
        assertTrue(IgScreen.listShows("SS_Active_Assignme...", "SS_Active_Assignment_1300_03Sep"));
        assertFalse(IgScreen.listShows("SS_Active...", "SS_Active_1300_03Sep")); // too short to tell
        assertFalse(IgScreen.listShows("SS_Active_1300_04...", "SS_Active_1300_03Sep"));
        assertTrue(IgScreen.listShows("SS_Active_1300_03Sep", "SS_Active_1300_03Sep"));
    }

    @Test public void buttonsAreFoundByTheirWord() {
        IgScreen main = screen(
                ln("(LOL) Universe Outpost", 1400, 506, 1632, 536), ln("Black Flag Privateers 38", 922, 908, 1172, 938),
                ln("Courses", 1083, 1022, 1175, 1052), ln("Missions", 1210, 1022, 1306, 1052),
                ln("Alliance", 1475, 1022, 1558, 1052), ln("Incidents", 1595, 1022, 1694, 1052),
                ln("Mail", 1752, 1022, 1797, 1052), ln("Depot", 1870, 1022, 1937, 1052));
        assertEquals("Alliance", main.find("Alliance").text);
        assertEquals(1774, main.find("mail").cx());
        assertNull(main.find("Confirm Create"));
        IgScreen.Line send = signups().find("Send");
        assertEquals(1950, send.cx());
    }

    @Test public void theGroupIconSitsUnderTheAllianceWall() {
        IgScreen.Line wall = ln("Alliance Wall", 1690, 180, 1860, 210);
        assertArrayEquals(new int[] { 1556, 606 }, IgScreen.groupIcon(wall));
        // Half the size on a smaller screen: half as far.
        IgScreen.Line small = ln("Alliance Wall", 845, 90, 930, 105);
        int[] at = IgScreen.groupIcon(small);
        assertEquals(778, at[0], 2);
        assertEquals(303, at[1], 2);
    }

    @Test public void aScrollThatMovesNothingIsTheEnd() {
        assertTrue(IgScreen.same(signups(), signups(), X0, Y0, X1, Y1));
        IgScreen moved = screen(ln("Nades", 905, 175, 984, 205), ln("96!", 919, 235, 964, 268));
        assertFalse(IgScreen.same(signups(), moved, X0, Y0, X1, Y1));
        assertFalse(IgScreen.same(screen(), screen(), X0, Y0, X1, Y1));
    }
}
