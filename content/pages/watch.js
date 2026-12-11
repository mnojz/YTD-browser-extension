(() => {
  "use strict";

  const layout = {
    name: "watch",
    // /clip/ is a trimmed video and carries the same action row. The hostname
    // guard is what keeps music.youtube.com out: it serves /watch URLs too, with
    // a different DOM (see music.js).
    matches() {
      const path = window.location.pathname;
      return (
        window.location.hostname === "www.youtube.com" &&
        (path.startsWith("/watch") || path.startsWith("/clip"))
      );
    },
    containers: [
      "ytd-watch-metadata #top-level-buttons-computed",
      "#top-level-buttons-computed",
      "ytd-watch-metadata #actions",
      "#actions",
    ],
    anchors: ["segmented-like-dislike-button-view-model"],
    variant: "pill",
    label: "Download",
    hideOwn: true,
    themeProbes: ["html", "ytd-app", "#content"],
    // The page URL is the video for this surface; a surface whose player
    // outlives the URL (YT Music) resolves it from the player instead.
    pageUrl: () => window.location.href,
  };

  const WATCH_REMOVAL_WINDOW_MS = 1500;
  globalThis.YtdContent.createWatch = ({ isUsableContainer, isRendered, rowChildOf }) => {
    let lastWatchMount = null;
    let watchFallback = null;

    function resolveTarget() {
      if (watchMountWasRemovedQuickly()) {
        const row = lastWatchMount.container;
        const container = row.parentElement?.closest("#actions, ytd-watch-metadata");
        if (container) watchFallback = { container, url: window.location.href };
      }

      if (
        watchFallback?.url === window.location.href &&
        watchFallback.container.isConnected &&
        isRendered(watchFallback.container)
      ) {
        return { container: watchFallback.container, anchor: null };
      }

      let fallback = null;
      for (const selector of layout.containers) {
        for (const row of document.querySelectorAll(selector)) {
          if (!isUsableContainer(row, layout)) continue;
          fallback ||= row;
          // The outer #actions can stay visible while an inner action row is
          // hidden. Accept only a visible anchor that belongs to this row.
          for (const anchor of row.querySelectorAll(layout.anchors.join(", "))) {
            if (
              anchor.closest("#top-level-buttons-computed, #actions") === row &&
              isRendered(anchor)
            ) {
              return { container: row, anchor: rowChildOf(row, anchor) };
            }
          }
        }
      }
      return fallback ? { container: fallback, anchor: null } : null;
    }

    // A surviving action row can remove the button while replacing its own
    // children. Rapid removals from the same row call for a different mount.
    function watchMountWasRemovedQuickly() {
      return (
        lastWatchMount?.url === window.location.href &&
        lastWatchMount.container.isConnected &&
        !lastWatchMount.button.isConnected &&
        performance.now() - lastWatchMount.insertedAt < WATCH_REMOVAL_WINDOW_MS
      );
    }

    function recordMount(button, container) {
      lastWatchMount = {
        button,
        container,
        url: window.location.href,
        insertedAt: performance.now(),
      };
    }

    return {
      ...layout,
      resolveTarget,
      watchMountWasRemovedQuickly,
      recordMount,
      clearMount() { lastWatchMount = null; },
      reset() {
        lastWatchMount = null;
        watchFallback = null;
      },
    };
  };
})();
