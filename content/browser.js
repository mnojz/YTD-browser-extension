(() => {
  "use strict";

  // Whether the user can actually see a node. This reads layout, so it is kept
  // off the mutation hot path (the observer runs ensureButton) and is only used
  // by the slower checks and by the poll.
  function isRendered(node) {
    if (typeof node.checkVisibility === "function") {
      try {
        // checkVisibilityCSS is what picks up display:none on the node itself or
        // on any ancestor, which is exactly what "YouTube parked this row out of
        // sight" looks like. Opacity is deliberately not part of the test: a row
        // that is fading in is still the row the user is looking at.
        return node.checkVisibility({ checkVisibilityCSS: true });
      } catch (error) {
        // Older engines reject the options bag; the bare call still covers
        // display:none and visibility:hidden.
        try {
          return node.checkVisibility();
        } catch (ignored) {
          /* fall through to the rect test below */
        }
      }
    }
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  globalThis.YtdContent = { isRendered };
})();
