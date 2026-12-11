(() => {
  "use strict";

  function debugLog(...args) {
    console.log("%c[ambxst-ytd]", "color:#3ea6ff;font-weight:bold", ...args);
  }

  globalThis.YtdContent.debugLog = debugLog;
})();
