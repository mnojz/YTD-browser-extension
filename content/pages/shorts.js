(() => {
  "use strict";

  // Shorts. The button goes in the round action column, under the share button,
  // which is what the round variant in button.css is styled for.
  //
  // The containers are the shapes current userscripts reach this overlay
  // through rather than a single selector: YouTube has moved this DOM more than
  // once, and the reels either side of the one being watched are all present in
  // the page. That is what the [is-active] candidates and the viewport flag are
  // for; anything they miss is caught by the container search and, failing that,
  // by the poll, which is the only place a button in the wrong reel gets moved.
  globalThis.YtdContent.shorts = {
    name: "shorts",
    matches() {
      return (
        window.location.hostname === "www.youtube.com" &&
        window.location.pathname.startsWith("/shorts/")
      );
    },
    containers: [
      "ytd-reel-video-renderer[is-active] ytd-reel-player-overlay-renderer #actions",
      "ytd-reel-video-renderer[is-active] #actions",
      "ytd-reel-video-renderer[active] #actions",
      "ytd-reel-player-overlay-renderer #actions",
      "ytd-shorts #actions",
      "#shorts-container #actions",
      "#actions",
    ],
    // The column is rebuilt by every overlay YouTube renders and its wrapper has
    // been renamed more than once, so it is not named here at all: the share
    // button is, and the row is whatever contains it. My own guesses at that
    // wrapper are what left this surface with no button at all.
    anchorFrom: /^share$/i,
    anchors: ["#share-button", "[aria-label=Share]", "[aria-label^=Share]"],
    anchorPatterns: [/share/i],
    // The chip is not copied here, only measured. YouTube's chip is an icon-only
    // circle: a label placed inside it spills out of the circle and takes the
    // chip's own text sizing, which is not what this column looks like. The
    // look is ours (button.css, gradient and top highlight included) and the
    // sizes come from the neighbour.
    // Shorts rows are a wrapper element with the chip nested inside, so the
    // button has to sit beside the wrapper. The YT Music like/dislike group is
    // the opposite: the dislike shape is the neighbour, and sitting directly
    // beside it is what puts the button between Dislike and what follows it.
    climbAnchor: true,
    variant: "reel",
    label: "Download",
    // The column has no download button of its own, so there is nothing of
    // YouTube's to hide and nothing to hand back when ours is missing.
    hideOwn: false,
    viewport: true,
    themeProbes: ["html", "ytd-app"],
    pageUrl: () => window.location.href,
  };
})();
