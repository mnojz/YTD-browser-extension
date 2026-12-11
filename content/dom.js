(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const MARK = {
    width: "11",
    height: "16",
    viewBox: "0 0 11 16",
    fill: "none",
    // The two outlines of the glyph: the note head at the bottom and the stem
    // above it, as one path each.
    paths: [
      "M7.58303 12.8232L9.64172 7.97294C10.7817 5.28719 11.3518 3.94433 10.768 3.32838C10.1842 2.71367 8.96505 3.37576 6.52673 4.70116C6.02209 4.97548 5.77092 5.11264 5.50025 5.11264C5.22957 5.11264 4.97727 4.97548 4.47376 4.70116C2.03546 3.37576 0.815145 2.71367 0.232519 3.32962C-0.352403 3.94433 0.218756 5.28719 1.35878 7.97418L3.41747 12.8232C4.31665 14.9404 4.76624 16.0002 5.50025 16.0002C6.23427 16.0002 6.68385 14.9417 7.58303 12.8232Z",
      "M6.35114 1.32617C8.37107 0.230703 9.38111 -0.316569 9.86481 0.191408C10.171 0.513732 10.0908 1.07571 9.75348 2.00879C8.97942 2.33322 7.99251 2.85492 6.73883 3.51758L6.73102 3.52149C6.12753 3.84051 5.82568 3.99992 5.50055 4C5.17389 4 4.86895 3.83953 4.26129 3.51758C3.00733 2.85477 2.01999 2.33408 1.24567 2.00977C0.908114 1.07637 0.828508 0.514091 1.13532 0.192384C1.61806 -0.316801 2.62964 0.230496 4.64997 1.32617C5.06705 1.55288 5.27632 1.66602 5.50055 1.66602C5.72373 1.6659 5.93094 1.55381 6.34528 1.3291L6.35114 1.32617Z",
    ],
  };

  // The mark, built through the SVG namespace API.
  //
  // It is written down here as data rather than as markup because nothing on
  // this extension hands a string of markup to the document: the YT Music page
  // asks for Trusted Types, where every way of doing that is refused outright
  // (innerHTML, outerHTML, DOMParser), so building the mark by parsing it threw
  // on every pass and the extension managed no button at all on the surface it
  // exists for. An element built through the API is not restricted, and the
  // glyph stays written down once, here, rather than copied into the callers.
  function markNode() {
    const svg = document.createElementNS(SVG_NS, "svg");
    for (const name in MARK) {
      if (name === "paths") continue;
      svg.setAttribute(name, MARK[name]);
    }
    for (const d of MARK.paths) {
      const outline = document.createElementNS(SVG_NS, "path");
      outline.setAttribute("d", d);
      outline.setAttribute("fill", "currentColor");
      svg.appendChild(outline);
    }
    return svg;
  }

  function element(tag, id, className) {
    const node = document.createElement(tag);
    if (id) node.id = id;
    if (className) node.className = className;
    return node;
  }

  Object.assign(globalThis.YtdContent, { element, markNode });
})();
