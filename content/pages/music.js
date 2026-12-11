(() => {
  "use strict";

  // YT Music. The player bar outlives the URL -- a track keeps playing while the
  // user browses /library -- so this surface is gated on the bar existing rather
  // than on the page, and the URL comes from the bar's own title link.
  //
  // The button goes immediately right of the like/dislike combo and *outside* it.
  // The group is a cluster YouTube lays out for the two buttons it holds, so a
  // third child inside it is either re-spaced by the group or clipped by it,
  // which of the two depending on a bar we cannot see from here. Beside the group
  // it is an ordinary member of the row, laid out by the row itself. Every
  // candidate is resolved *inside* the container, so the like buttons YT Music
  // renders on each playlist row cannot be mistaken for the player bar's.
  globalThis.YtdContent.music = {
    name: "ytmusic",
    matches() {
      return (
        window.location.hostname === "music.youtube.com" &&
        !!document.querySelector("ytmusic-player-bar")
      );
    },
    // The bar has been rearranged and the like/dislike pair has moved with it: it
    // used to sit beside the title in the middle group and now sits in the
    // right-hand group, with the queue and the overflow menu. So these are the
    // rows it has been seen in rather than the row it is in, and resolveTarget()
    // picks the one it actually turned up in. A row the anchor is not in would
    // leave the button at that row's end -- which is exactly where it ended up,
    // past the overflow menu, when the pair moved and the row did not move with
    // it. The group itself is deliberately not a candidate: it does hold the
    // anchor, so it would win, and that is the inside-the-cluster placement this
    // no longer wants.
    containers: [
      "ytmusic-player-bar .right-controls-buttons",
      "ytmusic-player-bar .middle-controls-buttons",
      "ytmusic-player-bar #right-controls",
      "ytmusic-player-bar #middle-controls",
      "ytmusic-player-bar",
    ],
    anchors: [
      "#button-shape-dislike",
      "ytmusic-like-button-renderer #button-shape-dislike",
      "ytmusic-like-button-renderer",
    ],
    anchorPatterns: [/dislike/i],
    // The anchor names the Dislike button, which sits inside the like/dislike
    // group. Climbing puts the button after the whole group, which is the same
    // place in the row and is not the inside of a cluster sized for two.
    climbAnchor: true,
    // The bar's buttons are not reimplemented here either: a hardcoded 40px box
    // sat a couple of pixels larger than its neighbours and, being centred in the
    // row, read as sitting above them. Copying the chip makes the box, its
    // margins, its icon size and its hover state the neighbour's own.
    chipFromAnchor: true,
    variant: "ytmusic",
    label: "Download",
    hideOwn: false,
    themeProbes: ["html", "ytmusic-app", "ytmusic-player-bar"],
    pageUrl() {
      // The bar's own link is the playing track; location.href is wherever the
      // user happens to be browsing.
      const link = document.querySelector(
        "ytmusic-player-bar a.title[href], ytmusic-player-bar a[href*=watch]"
      );
      const href = link && link.getAttribute("href");
      if (!href) return window.location.href;
      try {
        // The href in the bar is relative.
        return new URL(href, window.location.origin).href;
      } catch (error) {
        return window.location.href;
      }
    },
  };
})();
