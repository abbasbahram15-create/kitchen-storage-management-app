// The starter: asks which version of AxialKitchen is current and runs it. It never needs changing for a new version.
// The same two files are inside the Android app. Written in old JavaScript, so an old browser can at least say so.
(function () {
  "use strict";
  var home = "%DATABASE%", key = "%KEY%", android = /AxialKitchenApp\//.test(navigator.userAgent);
  var start = document.getElementById("start");
  var words = {
    offline: ["Can't reach AxialKitchen. Check your internet. Your data is safe.", "تعذّر الوصول إلى أكسيال كيتشن. تحقق من الإنترنت. بياناتك محفوظة.", "Try again / حاول مجدداً"],
    old: [android ? "This phone needs an update first. Open the Play Store and update \"Android System WebView\" and \"Chrome\"." : "This browser is too old for AxialKitchen. Update it, or use the newest Chrome or Edge.",
      android ? "يحتاج هذا الهاتف إلى تحديث أولاً. افتح متجر بلاي وحدّث \"Android System WebView\" و\"Chrome\"." : "هذا المتصفح قديم جداً. حدّثه أو استخدم أحدث إصدار من كروم أو إيدج.", "Try again / حاول مجدداً"],
    framed: ["AxialKitchen opens in its own window.", "يفتح أكسيال كيتشن في نافذته الخاصة.", "Open AxialKitchen / افتح أكسيال كيتشن"],
  };
  var said = "";
  function say(what) {
    if (said || !document.getElementById("start")) return; // the app is already on screen
    said = what; start.className = "said"; start.setAttribute("role", "alert");
    [0, 1].forEach(function (i) { var p = document.createElement("p"); p.textContent = words[what][i]; if (i) { p.lang = "ar"; p.dir = "rtl"; } start.appendChild(p); });
    var go = document.createElement("a"); go.textContent = words[what][2]; go.href = location.href;
    if (what === "framed") { go.target = "_blank"; go.rel = "noopener"; } else go.onclick = function (e) { e.preventDefault(); location.reload(); };
    start.appendChild(go);
  }
  // Inside another page someone could be tricked into pressing things they do not see.
  if (window.top !== window.self) return say("framed");
  // On a plain http address anyone on the same Wi-Fi could change this page and read passwords.
  if (window.isSecureContext === false) return location.replace(location.href.replace(/^http:/, "https:"));
  if (!("noModule" in HTMLScriptElement.prototype) || !window.AbortController || !window.HTMLDialogElement || !window.CSS || !CSS.supports("selector(:is(a))")) return say("old");
  window.addEventListener("error", function (e) { if (!e.target || e.target === window) say("old"); }); // it could not read the app
  window.addEventListener("online", function () { if (said === "offline") location.reload(); });

  // The browser offers installing once, and early: kept until the app asks for it.
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); window.axialInstall = e; });
  if (!android && navigator.serviceWorker) navigator.serviceWorker.register("sw.js").catch(function () {});

  function add(tag, about, done) {
    var e = document.createElement(tag);
    for (var k in about) e[k] = about[k];
    e.crossOrigin = "anonymous"; e.onload = done; e.onerror = function () { say("offline"); };
    document.head.appendChild(e);
  }
  var stop = new AbortController(), late = setTimeout(function () { stop.abort(); }, 20000);
  fetch(home + "/rest/v1/rpc/public_config", { method: "POST", headers: { "content-type": "application/json", apikey: key }, body: "{}", signal: stop.signal })
    .then(function (r) { if (!r.ok) throw r.status; return r.json(); })
    .then(function (now) {
      clearTimeout(late);
      if (!/^\d+-[0-9a-f]{32}$/.test(now.folder)) throw "nothing published yet";
      var from = home + "/storage/v1/object/public/app/" + now.folder + "/";
      window.axialStart = { config: now, at: Date.now() };
      add("link", { rel: "modulepreload", href: from + "main.js" });
      add("link", { rel: "stylesheet", href: from + "main.css" }, function () { add("script", { type: "module", src: from + "main.js" }); });
    })
    .catch(function () { say("offline"); });
})();
