(() => {
  "use strict";

  const { element, markNode, debugLog } = globalThis.YtdContent;

  // The project's own mark. Deliberately NOT YouTube's download arrow: this
  // glyph is the project logo and is what tells the custom button apart from
  // YouTube's own download button.
  const BUTTON_ID = "ambxst-ytd-download-button";
  const READY_CLASS = "ambxst-ytd-ready";

  // Bounds for a neighbouring button height worth copying. Anything outside is
  // a collapsed or unrendered node rather than a real button.
  const MIN_BUTTON_HEIGHT = 28;
  // The most a button may be shifted to sit level with its neighbour. Measured
  // in a real row the difference is single digit: a handful of pixels of
  // descender between a baseline and a vertical-align. Past this the button is
  // not misaligned but misplaced, and adjusting it would paper over that.
  const MAX_ALIGNMENT_SHIFT = 12;
  // The inline-level displays a box can take in a row. A copied chip that is
  // block-level would put our button on a line of its own, so that is the one
  // case where the button's own display is imposed rather than adopted.
  const INLINE_LEVEL_DISPLAYS = new Set([
    "inline",
    "inline-block",
    "inline-flex",
    "inline-grid",
  ]);
  // Which of the two sources of a baseline the button is given, chosen by
  // measurement. See lineUpWith.
  const LABEL_BASELINE_CLASS = "ambxst-ytd-button--label-baseline";
  // The last thing the YT Music pass reported, so the console is told about a
  // change rather than about every tick.
  let lastMetricsReport = "";
  const MAX_BUTTON_HEIGHT = 64;

  // The button is only considered present when it is both findable and still
  // attached to the document. A node that YouTube detached but that is still
  // referenced somewhere (or, more practically, a duplicate left over from a
  // half-finished injection) would otherwise satisfy the presence check and
  // stop the watchdog from re-injecting.
  function existingButton() {
    const button = document.getElementById(BUTTON_ID);
    return button && button.isConnected ? button : null;
  }

  // YouTube's own download button is hidden by a rule in button.css scoped to
  // the ready class, rather than by an inline style. YouTube re-renders its
  // action row and would drop an inline style set earlier, letting the original
  // button reappear next to ours.
  function markReady(on) {
    const root = document.documentElement;
    if (on) root.classList.add(READY_CLASS);
    else root.classList.remove(READY_CLASS);
  }

  // What the button beside ours is made of: the classes that give it its shape
  // and colour, and the chip itself, to take its content from. Taken from the
  // live element rather than written down here, so a restyle on YouTube's side
  // is inherited instead of having to be matched.
  function chipOf(anchor) {
    if (!anchor) return null;
    // What makes a chip: it carries a glyph and no text. The like/dislike group
    // holds both of its buttons and the button is placed after that group, so the
    // chip copied is whichever of them comes first -- they are the same button.
    // Requiring no text is what keeps a labelled button elsewhere in the group
    // from being the one whose contents ours is built from.
    const isChip = (node) =>
      !!node.querySelector("svg") && !(node.textContent || "").trim();
    const chip =
      (anchor.tagName === "BUTTON" && isChip(anchor) ? anchor : null) ||
      [...anchor.querySelectorAll("button")].find(isChip);
    if (!chip || !chip.className) return null;
    return { element: chip, className: String(chip.className) };
  }

  // The neighbour's own content, with our mark where its icon was, as nodes to
  // append. The wrappers are copied as they are, not as their class names: these
  // chips lay the glyph in a fixed icon slot and put a tap-feedback layer under
  // it, so a mark rebuilt from class names alone has no box to sit in and renders
  // at its own size beside icons twice as big. The mark's own size is not taken
  // from the slot: it is measured off the icon next door and applied by
  // button.css, because that slot does not always hand a percentage a definite
  // height to resolve against. See --ambxst-glyph-height in
  // matchNeighbourMetrics.
  function mirroredNodes(chip) {
    const mirror = chip.cloneNode(true);
    for (const icon of mirror.querySelectorAll("svg")) {
      icon.replaceWith(markNode());
    }
    return [...mirror.childNodes];
  }

  // The button-shaped element inside a row item, when the item wraps one. Used
  // to measure what the neighbour actually renders, since the wrapper is often
  // larger than the circle inside it.
  function chipElement(item) {
    if (!item) return null;
    if (item.tagName === "BUTTON") return item;
    return item.querySelector("button");
  }


  // The word under a neighbour's chip, styled to match it. YouTube's Shorts
  // labels are a size and a weight of its own choosing, and a guess at either
  // reads as a mismatch next to "Share" or "1.1M". The label is the innermost
  // element carrying text: the word itself, not the wrapper around it.
  function adoptLabel(button, item) {
    const label = button.querySelector(".ambxst-ytd-button-label");
    if (!label || !item) return;
    let word = null;
    for (const node of item.querySelectorAll("*")) {
      if (!(node.textContent || "").trim()) continue;
      if ([...node.children].some((child) => (child.textContent || "").trim())) continue;
      word = node;
      break;
    }
    if (!word) return;
    const style = window.getComputedStyle(word);
    for (const property of ["fontSize", "fontWeight", "lineHeight", "letterSpacing"]) {
      const value = style[property];
      if (value) label.style[property] = value;
    }
  }

  // The row's own alignment, matched rather than assumed. A box in an inline row
  // is placed by its baseline, and an inline-block's baseline is its last line
  // box: ours has none while the label is hidden, so the button sits on its
  // bottom edge while the chips around it -- whose own text is hidden but still
  // in flow -- sit on a text baseline a few pixels higher up inside the box.
  // That is the whole of "slightly higher than the buttons either side of it".
  //
  // Which of the two sources of a baseline is right depends on how YouTube builds
  // its chips, so it is not guessed: both are tried and the one the browser
  // leaves level is kept. Two states, and every pass re-picks the better of them,
  // so a restyled bar converges instead of drifting.
  function lineUpWith(button, neighbour) {
    if (!neighbour || neighbour === button) return 0;
    const current = levelWith(button, neighbour);
    if (Math.abs(current) < 2) return current;
    button.classList.toggle(LABEL_BASELINE_CLASS);
    const other = levelWith(button, neighbour);
    if (Math.abs(other) < Math.abs(current)) return other;
    // The other source did not help: put back the one that was closer and
    // re-apply its correction, so the pass ends where it started.
    button.classList.toggle(LABEL_BASELINE_CLASS);
    return levelWith(button, neighbour);
  }

  // What is still off, in px: positive means the button sits above the
  // neighbour and has to come down. The neighbour's own vertical-align is taken
  // first, and what is left over is measured away as a vertical-align length --
  // an axis the row is already aligning on, and one a row that aligns its
  // children some other way ignores outright, where a margin would go on shoving
  // the button about. Two passes, because the first gets level and the second
  // picks up the pixel rounding leaves behind. Every pass re-derives the value
  // from what the row is doing now, so a stale correction cannot survive a
  // restyle.
  function levelWith(button, neighbour) {
    const align = window.getComputedStyle(neighbour).verticalAlign;
    if (align && align !== "auto") button.style.verticalAlign = align;
    for (let pass = 0; pass < 2; pass += 1) {
      const delta = offsetFrom(button, neighbour);
      if (!delta || Math.abs(delta) > MAX_ALIGNMENT_SHIFT) return delta;
      button.style.verticalAlign = `${-delta}px`;
    }
    return offsetFrom(button, neighbour);
  }

  function offsetFrom(button, neighbour) {
    const theirs = neighbour.getBoundingClientRect();
    // A row parked out of sight measures 0, which is no signal either way.
    if (!theirs.height) return 0;
    return Math.round(theirs.top - button.getBoundingClientRect().top);
  }

  function buildButton(layout, anchor, onClick) {
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    // The variant class is what button.css styles: the watch page wants the
    // pill with the label beside the mark, Shorts wants a round button with the
    // label underneath. The markup is the same either way.
    button.className = `ambxst-ytd-button ambxst-ytd-button--${layout.variant}`;
    // The label beside the mark, which the variants that hide it keep for the
    // tooltip and for lineUpWith() to have something to put in flow.
    const labelNode = () => {
      const label = element("span", null, "ambxst-ytd-button-label");
      label.textContent = layout.label;
      return label;
    };
    let content = [markNode(), labelNode()];

    if (layout.chipFromAnchor) {
      const chip = chipOf(anchor);
      if (chip && chip.className) {
        // --native marks the button as carrying YouTube's own classes, which is
        // what tells button.css to leave its geometry alone.
        button.className =
          `${button.className} ambxst-ytd-button--native ${chip.className}`;
        // The row decides where this box sits, so it has to be the same kind of
        // box as the chips around it: an inline-level one, whose baseline is
        // derived the way theirs is. Imposing our own display instead put the
        // button's baseline somewhere its neighbours' were not, which read as a
        // button sitting a few pixels above them. Only a block-level chip is
        // overridden, because that would take the button off the row entirely.
        // Said here rather than in the stylesheet: a class on the element wins
        // there, and the copied one is exactly the class at issue.
        const display = window.getComputedStyle(chip.element).display;
        button.style.display = INLINE_LEVEL_DISPLAYS.has(display)
          ? display
          : "inline-flex";
        // The neighbour's own content, with our mark where its icon was: its
        // stylesheet then lays the mark out exactly as it lays out theirs.
        content = [...mirroredNodes(chip.element), labelNode()];
        debugLog(`inherited the neighbouring chip (${chip.className.split(" ")[0]})`);
      }
    }

    for (const node of content) button.appendChild(node);
    button.setAttribute("aria-label", "Download with Ambxst YTD");
    // The pill shows its label; the round variants hide it, so they carry the
    // text as a native tooltip instead (both surfaces show tooltips on hover).
    if (layout.variant !== "pill") button.title = layout.label;
    button.addEventListener("click", onClick);
    return button;
  }

  // YouTube changes its own button metrics periodically, so a hardcoded height
  // drifts out of line and the button reads as too small next to its
  // neighbours. Measure a real sibling button and adopt its height and pill
  // radius instead. The CSS default stays in place if nothing can be measured.
  function matchNeighbourMetrics(button) {
    // The round variants are measured against the button next door instead of
    // trusting a figure written here. A hardcoded 40px in the YT Music bar sat a
    // few pixels larger than the 36px buttons either side of it and, centred in
    // the row, read as sitting above them.
    if (button.classList.contains("ambxst-ytd-button--ytmusic")) {
      const neighbour = button.previousElementSibling || button.nextElementSibling;
      if (!neighbour || neighbour.id === BUTTON_ID) return;
      // The chip inside the shape, not the shape around it. What lines up in the
      // bar is the button you can see, and that is the box worth copying: a
      // wrapper carrying padding or a baseline of its own would hand us a
      // different one, taller or offset, and every measurement after it would
      // be taken against the wrong edge. Ours follows the like/dislike group, so
      // the element next door is that group and the chip is a level deeper inside
      // it -- the very chip the styling was copied from.
      const chip = (chipOf(neighbour) || {}).element || chipElement(neighbour) || neighbour;
      const box = chip.getBoundingClientRect();
      const height = Math.round(box.height);
      // These chips are square, so a measurement that reports no width is still
      // a usable box.
      const width = Math.round(box.width) || height;
      if (height >= MIN_BUTTON_HEIGHT && height <= MAX_BUTTON_HEIGHT && width > 0) {
        button.style.width = `${width}px`;
        button.style.height = `${height}px`;
        button.style.borderRadius = "50%";
      }
      // The mark is as tall as the icon next door and as wide as its own
      // proportions make it. Left to the icon slot copied around it, the mark
      // took its width from the slot and its height from its own aspect ratio
      // -- the slot is not guaranteed to have a definite height for a percentage
      // to resolve against -- so an 11:16 mark came out 35px tall beside 24px
      // squares. Measured, the two are the same height and read as the same
      // button; 20px is only what the box falls back to before this has run.
      const glyph = chip.querySelector("svg");
      const glyphHeight = glyph
        ? Math.round(glyph.getBoundingClientRect().height)
        : 0;
      if (glyphHeight >= 12 && glyphHeight <= 48) {
        button.style.setProperty("--ambxst-glyph-height", `${glyphHeight}px`);
      }
      const offset = lineUpWith(button, chip);
      // One line when the numbers change, not one per poll tick: this pass runs
      // for as long as the button is on the page, and a line every 750ms would
      // bury anything else in the console. What it says is the whole diagnosis of
      // a bar that will not sit level -- the two tops, the display the chip is on,
      // what was applied about it, and which baseline the button ended up on.
      const report = [
        `ytmusic: button top ${Math.round(button.getBoundingClientRect().top)}px`,
        `chip top ${Math.round(chip.getBoundingClientRect().top)}px`,
        `display ${window.getComputedStyle(chip).display}`,
        `vertical-align ${button.style.verticalAlign || "-"}`,
        `offset ${offset}px`,
        `baseline ${
          button.classList.contains(LABEL_BASELINE_CLASS) ? "label" : "bottom"
        }`,
      ].join(", ");
      if (report !== lastMetricsReport) {
        lastMetricsReport = report;
        debugLog(report);
      }
      return;
    }

    // The Shorts circle is the neighbour's chip, so both sizes are taken from
    // it: the box that becomes our circle and the icon inside it. The chip has
    // to be a real <button>; when the circle belongs to a wrapper instead, the
    // measurement would be of the wrapper plus the label, so it is skipped and
    // the CSS default stands.
    if (button.classList.contains("ambxst-ytd-button--reel")) {
      const item = button.previousElementSibling || button.nextElementSibling;
      if (!item || item.id === BUTTON_ID) return;
      const chip = chipElement(item);
      if (!chip) return;
      const box = Math.round(chip.getBoundingClientRect().height);
      const glyph = (() => {
        const icon = chip.querySelector("svg");
        return icon ? Math.round(icon.getBoundingClientRect().height) : 0;
      })();
      // The chip is a square of the neighbour's size with the mark inside it, so
      // a mark that is not itself square (this one is 11:16) cannot stretch the
      // circle into an ellipse. The padding that leaves the mark centred is
      // worked out in button.css from these two.
      if (box >= 24 && box <= 96 && glyph >= 12 && glyph <= 48) {
        button.style.setProperty("--ambxst-chip-size", `${box}px`);
        button.style.setProperty("--ambxst-glyph-height", `${glyph}px`);
      }
      adoptLabel(button, item);
      return;
    }

    // Only the pill copies its neighbour's height and radius.
    if (!button.classList.contains("ambxst-ytd-button--pill")) return;
    // Measure around the button itself rather than by searching the document
    // again: the container we were injected into is the only one whose children
    // are comparable buttons.
    const container = button.parentElement;
    if (!container) return;

    let height = 0;
    for (const node of container.children) {
      if (node === button || node.contains(button)) continue;
      const measured = Math.round(node.getBoundingClientRect().height);
      // Ignore collapsed or implausible boxes and keep looking.
      if (measured >= MIN_BUTTON_HEIGHT && measured <= MAX_BUTTON_HEIGHT) {
        height = measured;
        break;
      }
    }
    if (!height) return;

    button.style.height = `${height}px`;
    // A pill shape, matching YouTube's fully rounded action buttons.
    button.style.borderRadius = `${Math.round(height / 2)}px`;
    // Keep the glyph optically proportional to the taller button.
    const glyph = Math.round(Math.min(20, Math.max(14, height * 0.44)));
    button.style.setProperty("--ambxst-glyph-height", `${glyph}px`);
  }

  // Measuring once, at injection, catches a row that is already laid out and
  // misses one that is not: YouTube's font arrives after the first paint and
  // every baseline in the bar moves with it, so a correction taken before then is
  // a correction to a layout that no longer exists. Hence the repeat once the
  // frame is on screen and once the fonts are in -- and, as the general net for
  // anything else that changes the row later (a restyled bar, a track change that
  // rebuilds it), on the poll.
  function measureWhenSettled(button) {
    matchNeighbourMetrics(button);
    if (settleFrame) window.cancelAnimationFrame(settleFrame);
    settleFrame = window.requestAnimationFrame(() => {
      settleFrame = 0;
      if (button.isConnected) matchNeighbourMetrics(button);
    });
    const fonts = document.fonts;
    if (fonts && fonts.ready && typeof fonts.ready.then === "function") {
      fonts.ready.then(() => {
        if (button.isConnected) matchNeighbourMetrics(button);
      });
    }
  }

  // The button copies the height of the button next to it, and YouTube's action
  // row grows and shrinks with the viewport, so the measurement has to be
  // repeated. Coalesced into one frame per resize burst.
  let resizeFrame = 0;
  let settleFrame = 0;
  window.addEventListener(
    "resize",
    () => {
      if (resizeFrame) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = 0;
        const button = existingButton();
        if (button) matchNeighbourMetrics(button);
      });
    },
    { passive: true }
  );

  globalThis.YtdContent.button = {
    buildButton, existingButton, markReady, matchNeighbourMetrics, measureWhenSettled,
  };
})();
