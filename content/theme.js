(() => {
  "use strict";

  const THEME_ATTRS = ["darky", "lighty"];
  // ---------------------------------------------------------------- theme ----

  // Re-evaluated on every navigation because YouTube is a single page app and
  // the user can switch theme without a reload. Comparing against an exact
  // rgb() string breaks as soon as the browser serialises it differently, so
  // the luminance of the resolved colour decides instead.
  //
  // YouTube paints the page background on the document element, but not always
  // (some layouts paint it on ytd-app), so a few candidates are tried. If none
  // of them yields a parseable colour the current theme is kept rather than
  // forced to dark, which would otherwise flicker the button to the wrong
  // colours whenever the stylesheet was not ready yet.
  const THEME_PROBES = ["html", "ytd-app", "#content"];
  let lastThemeIsDark = true;

  function themeIsDark(probes) {
    for (const selector of probes && probes.length ? probes : THEME_PROBES) {
      const node = selector === "html" ? document.documentElement : document.querySelector(selector);
      if (!node) continue;
      const color = window.getComputedStyle(node).backgroundColor || "";
      const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(color);
      if (!match) continue;
      // A fully transparent background is not black: it means the page is
      // painted by one of the other probes, and reading it as black pinned the
      // button to the dark theme on a light page. The alpha channel was never
      // part of the match, so rgba(0, 0, 0, 0) -- what getComputedStyle
      // returns for an unpainted background -- decided the theme on its own
      // and the remaining probes were never reached.
      if (match[4] !== undefined && Number(match[4]) === 0) continue;
      // 0.2126/0.7152/0.0722 is the Rec. 709 luma weighting; the mid grey of
      // YouTube's two themes is far enough from 128 that a straight average
      // would misclassify the light theme.
      const luminance =
        0.2126 * +match[1] + 0.7152 * +match[2] + 0.0722 * +match[3];
      return luminance < 128;
    }
    return lastThemeIsDark;
  }

  function syncTheme(layout) {
    const root = document.documentElement;
    // Each surface paints its background somewhere different (YouTube on
    // ytd-app/#content, YT Music on the player bar), so the probe list comes from
    // the layout rather than being fixed.
    const isDark = themeIsDark(layout && layout.themeProbes);
    lastThemeIsDark = isDark;
    for (const attr of THEME_ATTRS) root.removeAttribute(attr);
    root.setAttribute(isDark ? "darky" : "lighty", "");
  }

  globalThis.YtdContent.syncTheme = syncTheme;
})();
