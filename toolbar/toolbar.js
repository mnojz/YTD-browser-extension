const runtime = (globalThis.browser || globalThis.chrome).runtime;
document.getElementById("version").textContent = runtime.getManifest().version;
document.getElementById("extension-id").value = runtime.id;
