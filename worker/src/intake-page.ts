/**
 * The intake and review pages: self-contained (no site assets), in Bob's brand, built for an iPhone.
 * Colours are the palette tokens of src/styles.css. The scripts are plain strings (not stringified
 * functions, which the bundler would rewrite), build the page with textContent only, and must not
 * contain backticks or a dollar-brace.
 */
import { INTAKE_LOGO } from "./intake-logo.generated";

const CSS = `:root{--ink:#172125;--teal:#16cbcd;--deep:#085a63;--pink:#e850ca;--plum:#690d58;--warm:#f6f3ec;--stone:#e9ece8;--line:#d8ddd9;--muted:#59605d}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--warm);color:var(--ink);font:17px/1.45 -apple-system,system-ui,sans-serif;padding-bottom:120px;-webkit-text-size-adjust:100%}
h1,h2,h3{font-family:'Barlow Condensed','Avenir Next Condensed','Arial Narrow',sans-serif;font-weight:800;line-height:1.1;margin:0}
header{background:var(--ink);color:#fff;text-align:center;padding:calc(16px + env(safe-area-inset-top)) 16px 20px;border-bottom:4px solid var(--pink)}header img{width:220px;max-width:70%;height:auto}h1{font-size:2rem;margin-top:10px}header p{color:#bcc5c2;margin:6px auto 0;max-width:420px;font-size:.95rem}
main{max-width:540px;margin:0 auto;padding:0 14px}h2{font-size:1.55rem;color:var(--deep);margin-bottom:8px}h3{font-size:1.2rem;margin:16px 0 6px}p{margin:0 0 8px}
section{background:#fff;border:1px solid var(--line);border-radius:20px;padding:16px;margin:16px 0;box-shadow:0 14px 34px -24px rgb(15 23 25/.35)}.news{border:2px solid var(--plum)}.hint{color:var(--muted);font-size:.92rem}
.badge{display:inline-block;background:var(--plum);color:#fff;font:700 .72rem/1 -apple-system,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.06em;border-radius:99px;padding:5px 8px;margin-right:8px;vertical-align:middle}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}label{display:block;font-size:.88rem;color:var(--muted)}
input[type=text],textarea{width:100%;min-height:48px;font:inherit;font-size:17px;color:var(--ink);background:#fff;border:1px solid #7c837f;border-radius:12px;padding:10px 12px;margin-top:2px}
textarea{min-height:80px}input:focus,textarea:focus,button:focus-visible{outline:3px solid var(--deep);outline-offset:1px}.tick{display:flex;gap:12px;align-items:center;min-height:46px;font-size:1rem;color:var(--ink)}.tick input{width:26px;height:26px;flex:none;accent-color:var(--deep)}
button,.pick{display:block;width:100%;min-height:52px;font:inherit;font-weight:700;border:0;border-radius:99px;background:var(--teal);color:var(--ink);cursor:pointer;text-align:center;padding:13px}
button.alt{background:var(--stone);min-height:44px;padding:8px 16px}.row{display:flex;gap:8px;margin-top:6px;align-items:center}.row button{width:auto;flex:none}.pick{background:var(--deep);color:#fff}.pick input{position:absolute;opacity:0;width:1px;height:1px}
.photo{margin-top:14px}.photo img{display:block;width:100%;max-height:230px;object-fit:cover;border-radius:14px;background:var(--stone);min-height:90px;margin-bottom:6px}.photo button{margin-top:6px}
.change{border-left:4px solid var(--plum);background:#fbf0f9;border-radius:8px;padding:8px 10px;margin-top:8px}.item{border-bottom:1px solid var(--line);padding:8px 0}del{color:var(--muted)}
footer{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid var(--line);padding:8px 14px calc(8px + env(safe-area-inset-bottom))}footer>div{max-width:540px;margin:0 auto}#status{text-align:center;font-size:.88rem;margin-bottom:6px;min-height:1.3em}`;

const HELPERS = String.raw`
  var app = document.getElementById("app");
  var status = document.getElementById("status");
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function say(t) { status.textContent = t; }
  function section(title, hint, kids, cls) {
    var head = [el("h2", { text: title })];
    if (hint) head.push(el("p", { class: "hint", text: hint }));
    return el("section", cls ? { class: cls } : {}, head.concat(kids));
  }
  function request(url, opts) {
    return fetch(url, opts).then(function (r) {
      if (r.ok) return r;
      return r.json().catch(function () { return {}; }).then(function (j) {
        var e = new Error((j.error && j.error.message) || "Something went wrong.");
        e.status = r.status;
        throw e;
      });
    });
  }
`;

export const INTAKE_SCRIPT =
  '(function () {\n  "use strict";' +
  HELPERS +
  String.raw`
  var token = location.hash.slice(1);
  var doneButton = document.getElementById("done");
  var values = {}, pending = {}, photos = [], maxPhotos = 40, doneRound = 0, timer = null, pendingDone = false, saving = Promise.resolve(true);

  function api(path, opts) {
    opts = opts || {};
    opts.headers = opts.headers || {};
    opts.headers.authorization = "Bearer " + token;
    return request("/bob-intake/" + path, opts);
  }
  function unsaved() { return pendingDone || Object.keys(pending).length > 0; }
  function save() {
    clearTimeout(timer);
    saving = saving.then(function () {
      if (!unsaved()) return true;
      var sent = pending, done = pendingDone;
      pending = {};
      say("Saving...");
      return api("answers", {
        method: "PUT",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ changes: sent, done: done })
      }).then(function () {
        if (done) pendingDone = false;
        say("Saved");
        return true;
      }, function (e) {
        Object.keys(sent).forEach(function (k) { if (!(k in pending)) pending[k] = sent[k]; });
        say("Not saved yet. " + (e.status ? e.message : "Check your signal."));
        clearTimeout(timer);
        if (e.status !== 401 && e.status !== 410) timer = setTimeout(save, 15000);
        return false;
      });
    });
    return saving;
  }
  function set(field, value) {
    values[field] = value;
    pending[field] = value;
    say("...");
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  }
  function now(field, fallback) { return field in values ? values[field] : fallback; }
  function tick(text, field, fallback) {
    var box = el("input", { type: "checkbox" });
    box.checked = now(field, fallback) === "yes";
    box.addEventListener("change", function () { set(field, box.checked ? "yes" : ""); });
    return el("label", { class: "tick" }, [box, el("span", { text: text })]);
  }
  function isNew(item) { return item.round > 1 && item.round > doneRound; }
  function heading(text, item) {
    var h = el("h3", {}, [isNew(item) ? el("span", { class: "badge", text: "New" }) : null]);
    h.appendChild(document.createTextNode(text));
    return h;
  }
  function priceBlock(seed, item) {
    var cells = seed.sizes.map(function (s) {
      var field = "price:" + item.id + "." + s.id;
      var input = el("input", { type: "text", inputmode: "decimal", maxlength: "30" });
      input.value = now(field, item.prices[s.id] || "");
      input.addEventListener("input", function () { set(field, input.value); });
      return el("label", { text: s.label + " $" }, [input]);
    });
    return el("div", {}, [heading(item.name, item), el("div", { class: "grid" }, cells)]);
  }
  function includeBlock(service) {
    var prefix = "include:" + service.id + ":";
    var names = service.options.slice();
    Object.keys(values).forEach(function (k) {
      if (k.indexOf(prefix) === 0 && names.indexOf(k.slice(prefix.length)) < 0) names.push(k.slice(prefix.length));
    });
    var list = el("div");
    function row(name) {
      list.appendChild(tick(name, prefix + name, service.current.indexOf(name) >= 0 ? "yes" : ""));
    }
    names.forEach(row);
    var input = el("input", { type: "text", maxlength: "200", placeholder: "Add your own" });
    function add() {
      var v = input.value.trim();
      if (!v || names.indexOf(v) >= 0) return;
      names.push(v);
      set(prefix + v, "yes");
      row(v);
      input.value = "";
    }
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") add(); });
    input.addEventListener("blur", add);
    return el("div", {}, [heading(service.name, service), list,
      el("div", { class: "row" }, [input, el("button", { type: "button", class: "alt", text: "Add", onclick: add })])]);
  }
  function question(q) {
    var field = "q:" + q.id;
    var box = el("textarea", { maxlength: "2000" });
    box.value = now(field, "");
    box.addEventListener("input", function () { set(field, box.value); });
    return el("label", {}, [heading(q.text, q), box]);
  }

  var photoList = el("div"), photoCount = el("p", { class: "hint" });
  function count() { photoCount.textContent = photos.length + " of " + maxPhotos + " photos added"; }
  function photoCard(id, url) {
    var img = el("img", { alt: "Your photo" });
    var caption = el("input", { type: "text", maxlength: "200", placeholder: "Caption (optional)" });
    caption.value = now("caption:" + id, "");
    caption.addEventListener("input", function () { set("caption:" + id, caption.value); });
    var card = el("div", { class: "photo" }, [img, caption]);
    card.appendChild(el("button", { type: "button", class: "alt", text: "Remove photo", onclick: function () {
      if (!confirm("Remove this photo?")) return;
      api("photos/" + id, { method: "DELETE" }).then(function () {
        photos = photos.filter(function (x) { return x !== id; });
        card.remove();
        count();
        say("Photo removed");
      }, function (e) { say(e.message); });
    } }));
    photoList.appendChild(card);
    if (url) img.src = url;
    else api("photos/" + id).then(function (r) { return r.blob(); }).then(function (b) { img.src = URL.createObjectURL(b); }, function () { img.alt = "Saved photo"; });
  }
  function uuid() {
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    var h = Array.from(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  // Redrawing through a canvas resizes and drops all metadata, including location.
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file could not be read.")); };
      img.onload = function () {
        URL.revokeObjectURL(url);
        var steps = [[2048, 0.82], [2048, 0.68], [1600, 0.7], [1200, 0.65]], i = 0;
        (function next() {
          var max = steps[i][0], scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * scale));
          c.height = Math.max(1, Math.round(img.naturalHeight * scale));
          var g = c.getContext("2d");
          g.fillStyle = "#fff";
          g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (b) {
            c.width = c.height = 0;
            if (b && b.size <= 1300000) resolve(b);
            else if (++i < steps.length) next();
            else reject(new Error("That photo is too large."));
          }, "image/jpeg", steps[i][1]);
        })();
      };
      img.src = url;
    });
  }
  var queue = Promise.resolve(), waiting = 0, failed = 0;
  function addFiles(files) {
    Array.from(files).forEach(function (file) {
      waiting++;
      queue = queue.then(function () {
        say("Adding photos, " + waiting + " to go. Keep this page open.");
        if (photos.length >= maxPhotos) throw new Error("That is the most photos allowed.");
        var id = uuid();
        return shrink(file).then(function (blob) {
          var send = function () { return api("photos/" + id, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: blob }); };
          return send().catch(send).then(function () {
            photos.push(id);
            photoCard(id, URL.createObjectURL(blob));
            count();
          });
        });
      }).catch(function () { failed++; }).then(function () {
        if (--waiting === 0) {
          say(failed ? failed + " photo(s) did not upload. Please add them again." : "Photos saved");
          failed = 0;
        }
      });
    });
  }

  function googleBlock(email) {
    var head = el("h2", {}, [el("span", { class: "badge", text: "New" })]);
    head.appendChild(document.createTextNode("Add me to your Google profile"));
    var steps = el("ol", {}, [
      el("li", { text: "Signed in to Google, search your business name and open your Business Profile." }),
      el("li", { text: "Tap Settings, then People and access, then Add." }),
      el("li", { text: "Enter " + (email || "the email I'll text you") + ", pick Manager and send it." })
    ]);
    return el("section", { class: "news" }, [
      head,
      el("p", { text: "So I can add your booking link, keep your hours and details right and add photos." }),
      el("p", { class: "hint", text: "You stay the owner and can remove me any time. It costs nothing. I will never ask for your password." }),
      steps,
      tick("Done", "check:google", "")
    ]);
  }

  function reviewBlock() {
    var head = el("h2", {}, [el("span", { class: "badge", text: "New" })]);
    head.appendChild(document.createTextNode("Send me your review link"));
    var box = el("input", { type: "text", inputmode: "url", maxlength: "500", placeholder: "Paste the link here" });
    box.value = now("link:review", "");
    box.addEventListener("input", function () { set("link:review", box.value); });
    return el("section", { class: "news" }, [
      head,
      el("p", { text: "So the button on your customers' receipts opens straight to leaving you a review." }),
      el("ol", {}, [
        el("li", { text: "Signed in to Google, search your business name and open your Business Profile." }),
        el("li", { text: "Tap Ask for reviews (it may say Get more reviews)." }),
        el("li", { text: "Tap Copy, then paste it below." })
      ]),
      el("label", { text: "Your review link" }, [box])
    ]);
  }

  function render(state) {
    var seed = state.seed;
    values = state.fields;
    doneRound = state.doneRound;
    maxPhotos = state.maxPhotos;
    photos = state.photos.slice();
    app.textContent = "";
    if (values["check:google"] !== "yes") app.appendChild(googleBlock(state.googleEmail));
    if (!values["link:review"]) app.appendChild(reviewBlock());
    var priced = seed.services.concat(seed.extras);
    var fresh = priced.filter(isNew).map(function (i) { return priceBlock(seed, i); })
      .concat(seed.services.filter(isNew).map(includeBlock))
      .concat(seed.questions.filter(isNew).map(question));
    var total = priced.filter(isNew).length + seed.questions.filter(isNew).length;
    if (total) app.appendChild(section(total + (total === 1 ? " new thing" : " new things") + " since your last visit", "Everything you sent before is still below.", fresh, "news"));
    var old = function (x) { return !isNew(x); };
    var blocks = priced.filter(old).map(function (i) { return priceBlock(seed, i); });
    blocks.push(tick("I checked these prices", "check:prices", ""));
    app.appendChild(section("Your prices", "The numbers filled in are only guesses. Change any that are wrong.", blocks));
    app.appendChild(section("What each service includes", "Tick what you really do.", seed.services.filter(old).map(includeBlock)));
    app.appendChild(section("A few questions", "Short answers are fine.", seed.questions.filter(old).map(question)));
    var file = el("input", { type: "file", accept: "image/*", multiple: "" });
    file.addEventListener("change", function () { addFiles(file.files); file.value = ""; });
    app.appendChild(section("Your photos", "Show off your work. Before and after shots are great, and you can pick many at once.", [
      tick("I have permission to use these photos", "check:permission", ""),
      el("label", { class: "pick", text: "Choose photos" }, [file]),
      photoCount,
      photoList
    ]));
    photos.forEach(function (id) { photoCard(id); });
    if (values["check:google"] === "yes") app.appendChild(googleBlock(state.googleEmail));
    if (state.fields["link:review"]) app.appendChild(reviewBlock());
    count();
    doneButton.hidden = false;
    say(doneRound ? "You can change anything, any time." : "Saves as you go.");
  }

  doneButton.addEventListener("click", function () {
    if (waiting) return say("Photos are still uploading. One moment.");
    if (photos.length && values["check:permission"] !== "yes" && !confirm("The photo permission box is not ticked. Finish anyway?")) return;
    pendingDone = true;
    save().then(function (ok) {
      if (ok) alert("All done. Thanks Bob! You can close this page, or use the same link to change something.");
    });
  });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") save(); });
  window.addEventListener("beforeunload", function (e) { if (waiting || unsaved()) { save(); e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("hashchange", function () { location.reload(); });

  if (!token) { app.textContent = "This page needs the full link. Please tap the link in your text message again."; return; }
  api("state").then(function (r) { return r.json(); }).then(render).catch(function (e) {
    app.textContent = e.status ? e.message : "Could not load. Check your signal and reload the page.";
  });
})();`;

export const REVIEW_SCRIPT =
  '(function () {\n  "use strict";' +
  HELPERS +
  String.raw`
  var only = document.getElementById("only"), mark = document.getElementById("mark"), data = null;
  var WORDS = { new: "NEW", changed: "CHANGED", removed: "REMOVED" };
  function when(at) { return new Date(at * 1000).toLocaleString(); }
  function badge(s) { return s === "same" ? null : el("span", { class: "badge", text: WORDS[s] }); }
  function fieldRow(f) {
    var past = data.history.filter(function (h) { return h.kind === "set" && h.field === f.field; });
    var box = el("div", { class: f.status === "same" ? "item" : "item change" }, [
      el("div", {}, [badge(f.status), el("strong", { text: f.label })])
    ]);
    if (f.status === "same") box.appendChild(el("div", { text: f.value || "(blank)" }));
    else box.appendChild(el("div", {}, [el("del", { text: f.old || "(blank)" }), el("span", { text: "  \u2192  " + (f.value || "(blank)") })]));
    var details = el("details", {}, [el("summary", { class: "hint", text: "History (" + past.length + ")" })]);
    past.forEach(function (h) {
      details.appendChild(el("div", { class: "hint", text: when(h.at) + ": " + (h.old || "(blank)") + " \u2192 " + (h.new || "(blank)") }));
    });
    box.appendChild(details);
    return box;
  }
  function photoRow(p) {
    var img = el("img", { alt: "Photo from round " + p.round, loading: "lazy" });
    request("/intake-review/photos/" + p.id).then(function (r) { return r.blob(); }).then(function (b) { img.src = URL.createObjectURL(b); });
    var caption = data.fields.filter(function (f) { return f.field === "caption:" + p.id; })[0];
    return el("div", { class: p.status === "same" ? "photo" : "photo change" }, [
      el("div", {}, [badge(p.status), el("span", { class: "hint", text: "Round " + p.round + (caption && caption.value ? ": " + caption.value : "") })]),
      img
    ]);
  }
  function draw() {
    var changedOnly = only.checked;
    var keep = function (x) { return !changedOnly || x.status !== "same"; };
    var fields = data.fields.filter(keep);
    var photos = data.photos.filter(function (p) { return keep(p) && (!p.gone || p.status !== "same"); });
    var total = data.fields.concat(data.photos).filter(function (x) { return x.status !== "same"; }).length;
    app.textContent = "";
    app.appendChild(el("p", { class: "hint", text: total + " change(s) since last reviewed. " + (data.doneAt ? "He last tapped Done " + when(data.doneAt) + "." : "He has not tapped Done yet.") }));
    var g = data.google;
    app.appendChild(section("Google profile", "", [
      el("p", { text: g.done ? "He marked it done." : "Not done yet." }),
      el("p", { class: "hint", text: "Invite email shown to him: " + (g.email || "none set, so it says you will text it") })
    ]));
    app.appendChild(section("Answers", fields.length ? "" : "Nothing to show.", fields.map(fieldRow)));
    app.appendChild(section("Photos", photos.length ? "" : "Nothing to show.", photos.map(photoRow)));
  }
  function load() {
    return request("/intake-review/data").then(function (r) { return r.json(); }).then(function (j) { data = j; draw(); }).catch(function (e) { app.textContent = e.message; });
  }
  only.addEventListener("change", function () { if (data) draw(); });
  mark.addEventListener("click", function () {
    if (!data) return;
    request("/intake-review/reviewed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seq: data.seq }) })
      .then(load).then(function () { say("Marked as reviewed"); }, function (e) { say(e.message); });
  });
  load();
})();`;

const html = (title: string, heading: string, intro: string, footer: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#172125"><title>${title}</title><style nonce="__NONCE__">${CSS}</style></head><body><header><img src="${INTAKE_LOGO}" alt="Bob's Mobile Detail" width="391" height="200"><h1>${heading}</h1><p>${intro}</p></header><main><div id="app">Loading...</div></main><footer><div><div id="status" role="status"></div>${footer}</div></footer><script nonce="__NONCE__">__SCRIPT__</script></body></html>`;

export const INTAKE_HTML = html(
  "Bob's site setup",
  "Hey Bob, let's set up your site.",
  "Fill in what you can. It saves as you go, and this same link brings you back. Nothing shows on your website until we go over it together.",
  `<button id="done" type="button" hidden>Done</button>`,
);

export const REVIEW_HTML = html(
  "Intake review",
  "What Bob sent",
  "Highlighted items are new or changed since you last marked this reviewed.",
  `<div class="row"><label class="tick"><input id="only" type="checkbox"><span>Only changes</span></label><button id="mark" type="button">Mark as reviewed</button></div>`,
);
