(() => {
  "use strict";

  const { shorts: SHORTS_LAYOUT, music: YTMUSIC_LAYOUT, isRendered, debugLog } = globalThis.YtdContent;
  const WATCH_LAYOUT = globalThis.YtdContent.createWatch({
    isUsableContainer,
    isRendered,
    rowChildOf,
  });
  const LAYOUTS = [SHORTS_LAYOUT, WATCH_LAYOUT, YTMUSIC_LAYOUT];

  // The first layout that applies to the page on screen, or null when the button
  // has no business here at all. A layout that throws while matching is skipped
  // rather than allowed to take the watchdog down with it.
  function activeLayout() {
    for (const layout of LAYOUTS) {
      try {
        if (layout.matches()) return layout;
      } catch (error) {
        debugLog(`layout ${layout.name} could not be matched`, error);
      }
    }
    return null;
  }

  // ------------------------------------------------------------ injection ----

  // A container the user is actually looking at. Rendered is not always enough:
  // Shorts keeps the neighbouring reels loaded, so on that surface the box also
  // has to intersect the viewport before the container counts as the live one.
  function isUsableContainer(node, layout) {
    if (!isRendered(node)) return false;
    if (layout.viewport && !isInViewport(node)) return false;
    return true;
  }

  function isInViewport(node) {
    const rect = node.getBoundingClientRect();
    if (!rect.width && !rect.height) return false;
    const viewportHeight = window.innerHeight || 0;
    const viewportWidth = window.innerWidth || 0;
    return (
      rect.bottom > 0 &&
      rect.top < viewportHeight &&
      rect.right > 0 &&
      rect.left < viewportWidth
    );
  }

  // Is the button sitting in a container that is still live? Being connected is
  // not enough: the button survives a layout change that moved the container the
  // user sees somewhere else (to another reel, to a row YouTube parked off
  // screen), and the watchdog would then report success forever while the user
  // looks at a row with no download button in it.
  //
  // A container that fails the test only counts as stale when some *other* one
  // passes it. When YouTube hides the whole area the placement is right and the
  // button comes back with it.
  function placementIsValid(button, layout) {
    if (layout === WATCH_LAYOUT) {
      const target = resolveTarget(layout);
      return (
        !!target &&
        button.parentElement === target.container &&
        (!target.anchor || button.previousElementSibling === target.anchor)
      );
    }
    if (layout.anchorFrom) {
      const target = resolveTarget(layout);
      // No neighbour on the page means there is nothing to sit beside, and the
      // placement cannot be judged: the next check injects again.
      if (!target) return false;
      return (
        target.container.contains(button) &&
        (!target.anchor || button.previousElementSibling === target.anchor)
      );
    }
    let buttonInStaleContainer = false;
    let someContainerUsable = false;
    for (const selector of layout.containers) {
      for (const node of document.querySelectorAll(selector)) {
        const usable = isUsableContainer(node, layout);
        if (node.contains(button)) {
          if (usable) return true;
          buttonInStaleContainer = true;
        } else if (usable) {
          someContainerUsable = true;
        }
      }
    }
    return buttonInStaleContainer && !someContainerUsable;
  }

  // The container's own child that holds a node. The button has to end up as a
  // sibling of the row's other buttons: inserting next to a <button> that lives
  // inside a wrapper element (which is how every one of these rows is built)
  // would bury ours inside a neighbour's chip, where it inherits the wrong shape
  // and gets clipped by it.
  function rowChildOf(container, node) {
    let current = node;
    while (current.parentElement && current.parentElement !== container) {
      current = current.parentElement;
    }
    return current;
  }

  // Finds an element by what it says it is, anywhere on the page. Used when a
  // surface's row cannot be named in advance: the row is rebuilt constantly and
  // its wrapper has been renamed, but the button it contains still says "Share".
  //
  // Preference, in order: on screen and on the right (which is where these
  // columns live), on screen, matching at all. Off-screen matches are last
  // because Shorts keeps the reels either side of the current one loaded, so a
  // plain document-order search finds a neighbour's button first.
  function findByLabel(pattern) {
    let visible = null;
    let fallback = null;
    for (const node of document.querySelectorAll(
      "[aria-label], [title], button, a, [role=button]"
    )) {
      // Each field on its own, so an anchored pattern like /^share$/i can
      // actually match: testing it against the three concatenated with spaces
      // meant it never could.
      const fields = [
        node.getAttribute("aria-label") || "",
        node.getAttribute("title") || "",
        node.textContent || "",
      ];
      if (!fields.some((field) => pattern.test(field))) continue;
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      if (!isInViewport(node)) {
        if (!fallback) fallback = node;
        continue;
      }
      if (rect.left > (window.innerWidth || 0) * 0.5) return node;
      if (!visible) visible = node;
    }
    return visible || fallback;
  }

  // The row an element belongs to: the nearest ancestor that holds a set of
  // buttons rather than a single one. On Shorts the share button sits in a
  // wrapper of its own, and inserting into that wrapper would put the button
  // inside a chip with no room for it -- the row is one level further out.
  function rowAround(node) {
    // What makes a child one of the row's buttons. Both shapes these rows come in
    // have to count: a real <button>, and a view-model wrapper that carries the
    // label itself (aria-label="Like" on the wrapper, nothing nested inside it).
    // Testing only whether a child *contains* a button scored a column of
    // labelled wrappers as one instead of five, so the row was never recognised
    // and the fallback buried our button inside its neighbour.
    const isButtonish = (child) =>
      child.tagName === "BUTTON" ||
      child.getAttribute("role") === "button" ||
      child.hasAttribute("aria-label") ||
      !!child.querySelector("button, [role=button], [aria-label]");
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (parent === document.body || parent === document.documentElement) break;
      if (!isRendered(parent)) continue;
      const buttonish = [...parent.children].filter(
        (child) => child === node || isButtonish(child)
      );
      if (buttonish.length >= 2) return parent;
    }
    return node.parentElement;
  }

  // Keep visible rows in selector order. If all are hidden, keep the
  // first match so the button can appear when YouTube reveals that row.
  function candidateRows(layout) {
    const seen = new Set();
    const rows = [];
    for (const selector of layout.containers) {
      for (const node of document.querySelectorAll(selector)) {
        if (seen.has(node)) continue;
        seen.add(node);
        if (isUsableContainer(node, layout)) rows.push(node);
      }
    }
    if (rows.length === 0 && seen.size) rows.push(seen.values().next().value);
    return rows;
  }

  // Where this layout's button goes: the container to inject into and the node to
  // sit beside, or null when neither can be found yet.
  function resolveTarget(layout) {
    if (layout === WATCH_LAYOUT) return WATCH_LAYOUT.resolveTarget();
    if (layout.anchorFrom) {
      const node = findByLabel(layout.anchorFrom);
      const container = node ? rowAround(node) : null;
      if (container) return { container, anchor: rowChildOf(container, node) };
    }
    // Not every candidate row is the one the button belongs in, and a row the
    // anchor is not in cannot place it: the fallback is to append to that row,
    // which is how the bar's button came to sit at the end of a group the
    // like/dislike pair had left. So a row the anchor is found in wins outright,
    // whatever order the candidates were written down in.
    const rows = candidateRows(layout);
    if (!rows.length) return null;
    for (const row of rows) {
      const anchor = findNamedAnchor(row, layout);
      if (anchor) return { container: row, anchor };
    }
    // Nothing named. The walk every descendant takes is kept out of
    // findNamedAnchor() so it is paid for only once no candidate held a named
    // anchor -- and it is still tried per row, for the same reason.
    for (const row of rows) {
      const anchor = findLabelledAnchor(row, layout);
      if (anchor) return { container: row, anchor };
    }
    return { container: rows[0], anchor: null };
  }

  // The node the button belongs beside, resolved *inside* the given container so
  // that an identical element elsewhere on the page -- another reel's share
  // button, a playlist row's dislike button -- cannot be picked up by mistake,
  // and climbed back to the container's own child so the insertion stays at the
  // same level as the buttons it matches.
  //
  // An explicit selector names the exact neighbour the button belongs beside.
  // Whether that neighbour is inserted into as it stands or climbed to the
  // wrapper it sits in is the layout's say: on the watch page the pair is one
  // element and the button follows it, on YT Music the neighbour is a button
  // inside the like/dislike group and the button belongs after the group.
  function findNamedAnchor(container, layout) {
    for (const selector of layout.anchors || []) {
      const node = container.querySelector(selector);
      if (!node || node === container) continue;
      return layout.climbAnchor ? rowChildOf(container, node) : node;
    }
    return null;
  }

  // The id or the label is often one level deeper than the row, and sometimes
  // inside a shadow root nothing here can see, so the last resort is what the
  // element says it is. Every descendant is considered, not only the buttons: on
  // Shorts the anchor is a wrapper whose only handle is the word it shows. Those
  // matches are always climbed, because a match picked by its text is exactly the
  // one that is likely to be nested inside a neighbour.
  function findLabelledAnchor(container, layout) {
    const patterns = layout.anchorPatterns || [];
    if (!patterns.length) return null;
    for (const node of container.querySelectorAll("*")) {
      const label = `${node.getAttribute("aria-label") || ""} ${
        node.textContent || ""
      }`;
      if (patterns.some((pattern) => pattern.test(label))) {
        return rowChildOf(container, node);
      }
    }
    return null;
  }

  globalThis.YtdContent.placement = { watch: WATCH_LAYOUT, activeLayout, placementIsValid, resolveTarget };
})();
