// The widget of a Pick The Score league. A website puts it where it wants the league to be:
// <script src="https://pickthescore.app/widget.js" data-league="…" data-lang="ru" async></script>
(function () {
    var script = document.currentScript;
    if (!script || !script.dataset.league) return;

    var origin = new URL(script.src).origin;
    var league = script.dataset.league;
    var lang = script.dataset.lang === "en" ? "en" : "ru";
    var storeKey = "pickthescore:" + league;

    var frame = document.createElement("iframe");
    frame.title = "Pick The Score";
    frame.scrolling = "no"; // the height follows the content, only a moment later
    frame.loading = "lazy"; // most visitors never scroll down to it
    // No height until the page answers: a widget that is switched off leaves no hole.
    frame.style.cssText = "display:block;width:100%;height:0;border:0;color-scheme:normal";
    frame.src = origin + "/widget/" + lang + "/" + encodeURIComponent(league);

    // The key of the player lives in the storage of this website: Safari forgets what a frame of another site stores.
    function read() {
        try {
            return localStorage.getItem(storeKey);
        } catch {
            return null;
        }
    }

    var ready = false;
    addEventListener("message", function (event) {
        var data = event.data;
        if (event.source !== frame.contentWindow || event.origin !== origin || !data || data.source !== "pickthescore") return;
        if (data.type === "ready") {
            ready = true;
            event.source.postMessage({ source: "pickthescore", type: "key", key: read() }, origin);
        } else if (data.type === "save") {
            try {
                localStorage.setItem(storeKey, String(data.key));
            } catch {
                // Storage is blocked: the player lasts until the page is closed.
            }
        } else if (data.type === "height") {
            frame.style.height = Math.ceil(Number(data.height) || 0) + "px";
        }
    });
    frame.addEventListener("load", function () {
        setTimeout(function () {
            if (!ready) console.warn("Pick The Score: the widget is switched off, or this website is not in its list.");
        }, 5000);
    });

    script.after(frame);
})();
