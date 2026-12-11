(function () {
  "use strict";

  const { placement, button, popup, debugLog, syncTheme } = globalThis.YtdContent;
  const { watch, activeLayout, placementIsValid, resolveTarget } = placement;
  const { buildButton, existingButton, markReady, matchNeighbourMetrics, measureWhenSettled } = button;

  // Watchdog timings. The first retry is quick because the action row is almost
  // always already there; the ceiling keeps a page that is still rendering from
  // being polled hundreds of times a second.
  const RETRY_MIN_MS = 120;
  const RETRY_MAX_MS = 1000;
  const POLL_MS = 750;

  // The URL a click should download, as resolved by the surface on screen.
  function currentPageUrl() {
    const layout = activeLayout();
    return layout && layout.pageUrl ? layout.pageUrl() : window.location.href;
  }

  // Idempotent and cheap: this is the hot path, run on every coalesced mutation
  // batch, so "already there" stays one lookup and "not there" stays one insert.
  // It answers "is our button on the page", not "is it in the right place" --
  // that is verifyButton, which reads layout and is deliberately kept off this
  // path.
  function ensureButton() {
    const layout = activeLayout();
    if (!layout) {
      removeButton();
      return false;
    }
    if (existingButton()) {
      // Re-assert the marker class: it is what hides YouTube's own download
      // button, and a theme change or an unrelated script touching <html> can
      // leave the button present but the class gone.
      markReady(!!layout.hideOwn);
      return true;
    }
    // Nothing of ours on the page. Hand the row back to YouTube's own download
    // button (button.css hides it only while ours is there) so the action row is
    // never left empty, and take it over again as soon as the injection below
    // succeeds. Both happen in this same task, so the swap is never painted.
    markReady(false);
    return injectButton(layout);
  }

  // The slow, thorough check: presence *and* placement. Run on the poll, on
  // navigation, and when the tab comes back to the foreground, where a layout
  // read is affordable and the page state has settled.
  function verifyButton() {
    const layout = activeLayout();
    if (!layout) {
      removeButton();
      return false;
    }
    const button = existingButton();
    if (button) {
      if (placementIsValid(button, layout)) {
        markReady(!!layout.hideOwn);
        // Re-measured on the way past, which is what keeps the button in step
        // with a row that changed its metrics after we last looked: a late font,
        // a restyled bar, a track change that rebuilt it.
        matchNeighbourMetrics(button);
        return true;
      }
      debugLog(`download button is outside the ${layout.name} container on screen`);
      watch.clearMount();
      button.remove();
    }
    markReady(false);
    return injectButton(layout);
  }

  function injectButton(layout) {
    const target = resolveTarget(layout);
    if (!target) return false;
    const container = target.container;
    // The anchor is the neighbour the button belongs beside: the like/dislike
    // pair on the watch page, the share button on Shorts, the dislike button in
    // the YT Music bar. It is not guaranteed to exist -- these are view models
    // YouTube has renamed before, and every surface does without some of them --
    // so falling back to the end of the container keeps the button injectable
    // rather than failing forever on a missing anchor.
    const anchor = target.anchor;
    const button = buildButton(layout, anchor, (event) => popup.show(event, currentPageUrl));
    if (layout === watch) watch.recordMount(button, container);
    if (anchor) anchor.insertAdjacentElement("afterend", button);
    else container.appendChild(button);
    if (!button.isConnected) return false;
    measureWhenSettled(button);
    markReady(!!layout.hideOwn);
    debugLog(`injected download button (${layout.name})`);
    return true;
  }

  function removeButton() {
    watch.reset();
    const button = existingButton();
    if (button) button.remove();
    markReady(false);
    popup.close();
  }

  // ------------------------------------------------------------- watchdog ----
  //
  // A watch page mutates constantly -- player, comments, ads, recommendations
  // -- and YouTube throws the whole action row away every time the video
  // changes. The deterministic version of that bug (an observer that was armed
  // only on the error path, then disarmed on success) is what the current shape
  // fixes: the watchdog is armed for as long as a watch page is on screen and
  // every mechanism funnels into the same idempotent check.
  //
  // Three mechanisms keep the button alive:
  //   * the MutationObserver, which repairs the button in the same task that
  //     YouTube drops it,
  //   * a self-sustaining retry, for a row that appears without producing an
  //     observed mutation,
  //   * a slow poll, as a backstop for a rendering path that mutates nothing
  //     at all, and the only place a button that is present but in the wrong row
  //     gets moved.
  // On top of those, the tab becoming visible again forces a check, because a
  // background tab has its timers throttled and its frames suspended.
  let observer = null; // MutationObserver, armed while a watch page is up
  let retryTimer = null; // backoff retry while the button is missing
  let lastUrl = window.location.href;
  let retryDelay = RETRY_MIN_MS;

  // The watchdog is the only thing keeping the button alive, so no single check
  // may be able to take it down. Anything the page does to us while we are
  // touching its DOM -- a custom element reacting synchronously, a layout read
  // on a node that is being torn down -- surfaces here as a caught error and a
  // retry, instead of an uncaught exception that would kill the retry chain and
  // leave the button gone until the next navigation.
  function attempt(check) {
    try {
      return check();
    } catch (error) {
      debugLog("download button check failed", error);
      return false;
    }
  }

  // Short and growing: the row is usually there within a frame or two, and a
  // failed attempt is cheap (an id lookup plus two queries) so the backoff can
  // stay aggressive at the start and relax to a second when the page is slow.
  function scheduleRetry() {
    if (retryTimer !== null) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      if (attempt(ensureButton)) {
        retryDelay = RETRY_MIN_MS;
        return;
      }
      // Re-arm from inside the callback instead of waiting for the next
      // mutation. A page that goes quiet after a failed attempt (a slow
      // connection, a throttled tab, a paused player) produces no further
      // mutations, and a one-shot timer gives up at exactly that point.
      retryDelay = Math.min(RETRY_MAX_MS, Math.round(retryDelay * 1.6));
      scheduleRetry();
    }, retryDelay);
  }

  function onMutations() {
    // A site observer that removes every insertion can keep triggering ours.
    // Use the retry timer to get out of that loop and try the outer container.
    if (watch.watchMountWasRemovedQuickly()) {
      markReady(false);
      scheduleRetry();
      return;
    }

    // Deliberately not deferred to requestAnimationFrame any more. The observer
    // already delivers one callback per batch, so the extra frame bought nothing
    // and cost two real problems: frames are suspended in a background tab, so a
    // video changed while the tab was hidden was not repaired until the tab came
    // back; and the repair lost the race with the paint, so the action row was
    // visibly empty for a frame on every change (ours removed, YouTube's hidden).
    if (!attempt(ensureButton)) scheduleRetry();
  }

  function onPoll() {
    // YouTube can update the URL without delivering its navigation event.
    // Keep polling even when there is no active layout so a return to a
    // video can restart the observer and retries.
    if (window.location.href !== lastUrl) {
      onNavigate();
      return;
    }
    if (!activeLayout()) {
      if (observer) {
        disarmWatchdog();
        removeButton();
      }
      return;
    }
    if (!observer) armWatchdog();
    // The thorough check: this is where a button that is present but sitting in
    // a stale or hidden row is moved. One layout read per tick, which is why it
    // lives here and not on the mutation path.
    if (!attempt(verifyButton)) scheduleRetry();
  }

  function armWatchdog() {
    // Observed on the document element rather than on body: a page that replaces
    // its own body would otherwise leave the observer watching a detached tree,
    // and nothing would ever be seen again.
    if (!observer && document.documentElement) {
      observer = new MutationObserver(onMutations);
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    }
    // Reset the backoff: a fresh navigation deserves a fast first attempt.
    retryDelay = RETRY_MIN_MS;
    scheduleRetry();
  }

  function disarmWatchdog() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    retryDelay = RETRY_MIN_MS;
  }

  // Called when the tab becomes visible again (and when the window regains
  // focus). Both are events this content script would otherwise never hear, and
  // both happen right before the user looks at the page -- the worst possible
  // moment to be missing a button. It is also the catch-all for a navigation
  // whose event never reached us at all: if no watchdog is armed and this is a
  // watch page, one is armed here.
  function onForeground() {
    if (!activeLayout()) {
      removeButton();
      disarmWatchdog();
      return;
    }
    if (!observer) armWatchdog();
    attempt(verifyButton);
  }

  // YouTube does not reload the page when moving between videos, so a one-shot
  // injection at load time would miss every navigation after the first. React to
  // the app's own navigation event and to history changes.
  //
  // Whatever happens here, the watchdog is armed afterwards: yt-navigate-finish
  // is not a reliable "the new row is in the DOM" signal. Depending on the
  // navigation it fires before YouTube has built the new action row, or after it
  // has already built and will shortly replace it again. Arming unconditionally
  // is what makes the button survive both orderings.
  function onNavigate() {
    lastUrl = window.location.href;
    syncTheme(activeLayout());
    // The popup is built for the video that is being left, so it always goes.
    popup.close();
    if (!activeLayout()) {
      removeButton();
      disarmWatchdog();
      return;
    }
    // The button itself is deliberately NOT torn down and rebuilt here. It used
    // to be, which guaranteed a window with no button on every navigation, and
    // with YouTube's own button hidden by our ready class that window was an
    // empty action row. The button is tied to no particular video -- it reads
    // window.location.href when it is clicked -- so the watchdog keeping it in
    // step with the DOM is all that is needed.
    try {
      // Best effort, so a video that is already on screen has the button in the
      // same task rather than a retry or a poll tick later.
      attempt(verifyButton);
    } finally {
      // Armed even if the check threw: the observer is the only thing that can
      // repair the button afterwards.
      armWatchdog();
    }
  }


  // ------------------------------------------------------------------ init ----

  // The theme can change without a navigation: following the OS appearance is
  // the default in YouTube, and the setting can also be flipped from the
  // account menu on a page the user never navigates away from.
  const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
  if (colorScheme && typeof colorScheme.addEventListener === "function") {
    colorScheme.addEventListener("change", () => {
      syncTheme(activeLayout());
      const button = existingButton();
      if (button) matchNeighbourMetrics(button);
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) onForeground();
  });
  // focus fires when the window regains focus without the tab ever being
  // reported as hidden (two windows side by side, for instance).
  window.addEventListener("focus", onForeground);

  // Capture page events even if they do not bubble to window. The page data
  // can update separately from navigation, after the new video row is ready.
  window.addEventListener("yt-navigate-finish", onNavigate, true);
  window.addEventListener("yt-page-data-updated", onForeground, true);
  window.addEventListener("popstate", onNavigate);
  window.addEventListener("pageshow", onForeground);
  window.setInterval(onPoll, POLL_MS);
  onNavigate();
})();

