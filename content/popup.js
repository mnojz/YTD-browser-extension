(() => {
  "use strict";

  const { element, markNode } = globalThis.YtdContent;

  // Every id the popup uses is namespaced for the same reason the button id is:
  // the popup is attached to the top level of a page we do not control, and a
  // bare "popup-bg" can collide with an element YouTube (or another extension)
  // already owns.
  const POPUP_ID = "ambxst-ytd-popup-bg";
  const FORMAT_NAME = "ambxst-ytd-format";

  function closePopup() {
    const overlay = document.getElementById(POPUP_ID);
    if (overlay) overlay.remove();
  }

  // `id` is unused now: the radio ids are derived from the group name so that
  // they cannot collide with an element of the host page, and `common` is what
  // the bridge actually understands.
  const FORMAT_OPTIONS = [
    { common: "UHD", label: "2160p (4k)", checked: false },
    { common: "QHD", label: "1440p (2k)", checked: false },
    { common: "FHD", label: "1080p", checked: true },
    { common: "HD", label: "720p", checked: false },
    { common: "SD", label: "480p", checked: false },
    { common: "mp3", label: "mp3", checked: false },
  ];

  function buildFormatRow(format, index) {
    const row = element("div", null, "popup-format-box");
    const radio = element("input");
    radio.id = `${FORMAT_NAME}-${index}`;
    radio.type = "radio";
    // A private group name: "mediaFormat" is a generic enough name that a
    // document-wide query for it could pick up a radio from the host page.
    radio.name = FORMAT_NAME;
    radio.checked = format.checked;
    radio.dataset.format = format.common;

    const label = element("label");
    // Ties the text to the control, so clicking the label selects the row and
    // screen readers announce the option instead of an unlabelled radio.
    label.htmlFor = radio.id;
    label.textContent = format.label;

    const common = element("span");
    common.textContent = format.common;

    // The whole row selects, so the target is a comfortable 40px tall instead
    // of only the 20px radio.
    row.addEventListener("click", () => {
      radio.checked = true;
    });

    row.append(radio, label, common);
    return row;
  }

  function buildPopup(pageUrl) {
    const overlay = element("div", POPUP_ID);
    // Clicking the backdrop closes. The clicks are also stopped from reaching
    // the page underneath, which would otherwise be a YouTube element that
    // reacts to stray clicks.
    overlay.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.target === overlay) closePopup();
    });

    const box = element("div", "ambxst-ytd-popup-box");
    overlay.appendChild(box);

    const header = element("div", "ambxst-ytd-popup-header");
    // The icon is the project mark, the same glyph as the button, built as a
    // real inline svg so it inherits the theme colour from CSS. A bare div with
    // no background image (which is what this used to be) rendered as an empty
    // 50px gap.
    const icon = element("div", "ambxst-ytd-popup-icon");
    icon.appendChild(markNode());
    const title = element("div", "ambxst-ytd-popup-title");
    title.textContent = "Download Video";
    header.append(icon, title);
    box.appendChild(header);

    const selection = element("div", "ambxst-ytd-popup-format-selection");
    FORMAT_OPTIONS.forEach((format, index) => {
      selection.appendChild(buildFormatRow(format, index));
    });
    box.appendChild(selection);

    const confirm = element("button", "ambxst-ytd-popup-download-button");
    confirm.type = "button";
    confirm.textContent = "Download";
    confirm.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      // Scoped to this popup. A document-wide lookup could resolve to a radio
      // belonging to the page or to a second popup, and would then send a
      // format the user never picked.
      const selected = overlay.querySelector(
        `input[name="${FORMAT_NAME}"]:checked`
      );
      if (!selected) return;
      const request = YtdExtensionUrl.buildRequest(
        pageUrl,
        selected.dataset.format
      );
      // Close first: handing the URL to the browser does not unload the page
      // (the protocol handler is a separate application), so the overlay would
      // otherwise stay on screen behind the download dialog.
      closePopup();
      // url.js inserts the format into the query string instead of appending it,
      // so a page URL with no query string, or one ending in a "#fragment",
      // still sends a readable format and keeps its other parameters.
      window.location.href = request;
    });
    box.appendChild(confirm);

    const close = element("button", "ambxst-ytd-popup-close-button");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      closePopup();
    });
    box.appendChild(close);

    return overlay;
  }

  function show(event, getPageUrl) {
    // The button is a real <button> living inside YouTube's action row, so a
    // plain click also reaches the row's own listeners. Swallow it: YouTube
    // must not treat our button as one of its own.
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    // Guard against stacking popups on a fast double click.
    if (document.getElementById(POPUP_ID)) return;
    const host = document.body || document.documentElement;
    if (!host) return;
    host.appendChild(buildPopup(getPageUrl()));
  }

  // Escape closes the popup, which is what users expect from an overlay. The
  // listener is permanent (it is one function for the life of the page) but the
  // work it does is a single guarded lookup.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!document.getElementById(POPUP_ID)) return;
    event.stopPropagation();
    closePopup();
  });

  globalThis.YtdContent.popup = { close: closePopup, show };
})();
