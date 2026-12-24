/* ==========================================================================
   Content renderer
   --------------------------------------------------------------------------
   Loads JSON from /data and binds it into the page's HTML.

   HTML conventions:
     <body data-page="contact">          -> loads data/site.json + data/contact.json
     data-bind="path.to.value"            -> fills text (or HTML with data-html)
     data-attrs="href:url,src:image"      -> fills attributes from paths
     data-html                            -> treat the bound value as HTML
     data-list="path.to.array"            -> element containing a <template>;
                                             the template is cloned per item
     data-bind="."                        -> the item itself (for lists of strings)
   Project pages (projects.html / project.html) are handled specially.
   ========================================================================== */

(function () {
  "use strict";

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  function loadJSON(path) {
    return fetch(path, { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error(path + " (" + res.status + ")");
      return res.json();
    });
  }

  /* Projects marked "template": true are authoring scaffolding — never shown. */
  function loadProjects() {
    return loadJSON("data/projects.json").then(function (list) {
      return (Array.isArray(list) ? list : []).filter(function (p) {
        return p && p.template !== true;
      });
    });
  }

  function getPath(obj, path) {
    if (!path || path === ".") return obj;
    return path.split(".").reduce(function (o, k) {
      return (o == null ? undefined : o[k]);
    }, obj);
  }

  /* Strip HTML tags to get plain text (for <title>, alt, etc.). */
  function plain(html) {
    var d = document.createElement("div");
    d.innerHTML = html == null ? "" : String(html);
    return d.textContent || "";
  }

  /* ---------- Media (images, YouTube videos, Instagram reels) ---------- */
  function youtubeId(value) {
    if (!value) return "";
    var v = String(value).trim();
    var m = v.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{6,})/i);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{6,}$/.test(v)) return v; // a bare video id
    return "";
  }

  function instagramRef(value) {
    if (!value) return null;
    var m = String(value).trim().match(/instagram\.com\/(reels?|p|tv)\/([A-Za-z0-9_-]+)/i);
    if (!m) return null;
    var kind = m[1].toLowerCase();
    if (kind === "reels") kind = "reel";
    return { kind: kind, id: m[2] };
  }

  /* A media entry is a path string, an image object { src, caption, full, alt },
     a manifest reference { media: "<id>" }, or a video object
     { video|youtube|instagram: <url or id>, caption, poster, title }. */
  function mediaInfo(item) {
    if (window.SiteMedia) return window.SiteMedia.resolveEntry(item);
    if (typeof item === "string") return { type: "image", src: item };
    var o = item || {};
    var vid = youtubeId(o.video || o.youtube);
    if (vid) {
      return {
        type: "video", provider: "youtube", video: vid,
        poster: o.poster || "", caption: o.caption || "", title: o.title || ""
      };
    }
    var ig = instagramRef(o.video || o.instagram);
    if (ig) {
      return {
        type: "video", provider: "instagram", kind: ig.kind, video: ig.id,
        poster: o.poster || "", caption: o.caption || "", title: o.title || ""
      };
    }
    if (o.embed) {
      return { type: "embed", src: o.embed, caption: o.caption || "", title: o.title || "", height: o.height || "" };
    }
    return { type: "image", src: o.src || "", caption: o.caption || "", alt: o.alt || "", full: o.full || "" };
  }

  function videoPoster(info) {
    if (info.poster) return info.poster;
    if (info.provider === "instagram") return ""; // no predictable thumbnail
    return "https://img.youtube.com/vi/" + info.video + "/hqdefault.jpg";
  }

  /* Value stored in data-video: a bare YouTube id, or "ig:<kind>:<id>". */
  function videoRef(info) {
    return info.provider === "instagram"
      ? "ig:" + (info.kind || "reel") + ":" + info.video
      : info.video;
  }

  /* Fill a tile's poster image. Videos without one (Instagram) keep just the
     play badge, so drop the <img> rather than leaving a broken image behind. */
  function applyPoster(img, info, alt) {
    if (!img) return;
    img.setAttribute("alt", plain(alt || info.caption) || "Video");
    var src = videoPoster(info);
    if (src) { img.setAttribute("src", src); return; }
    var host = img.parentNode;
    if (host) host.classList.add("is-posterless");
    if (host) host.removeChild(img);
  }

  /* ---------- Attribute binding ---------- */
  function applyAttrs(el, scope) {
    var spec = el.getAttribute("data-attrs");
    if (!spec) return;
    spec.split(",").forEach(function (pair) {
      var i = pair.indexOf(":");
      if (i < 0) return;
      var attr = pair.slice(0, i).trim();
      var path = pair.slice(i + 1).trim();
      var val = getPath(scope, path);
      if (val == null || val === "") {
        el.removeAttribute(attr);
        if (attr === "href") el.classList.add("no-link");
      } else {
        el.setAttribute(attr, val);
        if (attr === "href") el.classList.remove("no-link");
      }
    });
  }

  function bindEl(el, scope) {
    applyAttrs(el, scope);
    if (!el.hasAttribute("data-bind")) return;
    var val = getPath(scope, el.getAttribute("data-bind"));
    if (Array.isArray(val)) val = val.join("");
    if (el.hasAttribute("data-html")) {
      el.innerHTML = val == null ? "" : String(val);
    } else {
      el.textContent = val == null ? "" : String(val);
    }
  }

  /* ---------- List rendering ---------- */
  function renderList(container, scope) {
    var path = container.getAttribute("data-list");
    var tpl = null;
    Array.prototype.slice.call(container.children).forEach(function (ch) {
      if (!tpl && ch.tagName === "TEMPLATE") tpl = ch;
    });
    if (!tpl) return;

    var items = getPath(scope, path);
    if (!Array.isArray(items)) items = items == null ? [] : [items];

    Array.prototype.slice.call(container.children).forEach(function (ch) {
      if (ch !== tpl) container.removeChild(ch);
    });

    items.forEach(function (item) {
      var frag = tpl.content.cloneNode(true);
      bindScope(frag, item);
      container.appendChild(frag);
    });
  }

  /* Bind a root node against a scope object. Expands nested lists first. */
  function bindScope(root, scope) {
    $all("[data-list]", root).forEach(function (c) { renderList(c, scope); });
    $all("[data-bind], [data-attrs]", root).forEach(function (el) {
      if (el.closest("[data-list]")) return;
      bindEl(el, scope);
    });
  }

  /* ---------- Site-wide values ---------- */
  function applySite(site) {
    $all("[data-social]").forEach(function (el) {
      var key = el.getAttribute("data-social");
      var url = site.social ? site.social[key] : null;
      if (url) { el.setAttribute("href", url); el.classList.remove("no-link"); }
    });
  }

  /* ---------- Projects ---------- */
  function cardNode(p) {
    var tpl = document.getElementById("project-card");
    if (!tpl) return null;
    var frag = tpl.content.cloneNode(true);
    var url = "project.html?id=" + encodeURIComponent(p.id || "");

    var media = frag.querySelector(".card-media");
    if (media) media.setAttribute("href", url);
    var titleLink = frag.querySelector(".card-title a");
    if (titleLink) titleLink.setAttribute("href", url);
    var img = frag.querySelector(".card-media img");
    if (img) {
      var thumbPath = p.thumbnail || "assets/img/placeholder.svg";
      var thumbMedia = window.SiteMedia ? window.SiteMedia.imageForSource(thumbPath) : null;
      img.setAttribute("src", window.SiteMedia ? window.SiteMedia.thumbnailForPath(thumbPath) : thumbPath);
      img.setAttribute("alt", plain(p.title) || "Project");
      if (thumbMedia && thumbMedia.width) {
        img.setAttribute("width", thumbMedia.width);
        img.setAttribute("height", thumbMedia.height);
      }
    }
    var article = frag.querySelector(".card");
    if (article) article.setAttribute("data-tags", (p.tags || []).join("|"));

    bindScope(frag, p);
    return frag;
  }

  /* Projects are always ordered by id, ascending — my ranking, most important
     first. Numeric-aware, so "2" comes before "10". */
  function byId(a, b) {
    return String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
  }

  function renderFeatured(projects) {
    var grid = $("#featured-projects");
    if (!grid) return;
    var list = projects.filter(function (p) { return p.featured; });
    if (!list.length) list = projects.slice(0, 3);
    if (!list.length) {
      grid.innerHTML = '<p class="empty-state" style="grid-column:1/-1;">No projects yet.</p>';
      return;
    }
    list.slice().sort(byId).forEach(function (p) { var n = cardNode(p); if (n) grid.appendChild(n); });
  }

  function renderGalleryGrid(items) {
    var grid = $("#gallery-grid");
    if (!grid) return;
    var tplI = document.getElementById("tpl-gallery-image");
    var tplV = document.getElementById("tpl-gallery-video");
    (items || []).forEach(function (item) {
      var m = mediaInfo(item);

      if (m.type === "video") {
        if (window.SiteMedia) {
          var mediaButton = window.SiteMedia.createVideoButton(m, {
            gallery: true,
            className: "gallery-item gallery-item--video"
          });
          if (mediaButton) { grid.appendChild(mediaButton); return; }
        }
        if (!tplV) return;
        var vf = tplV.content.cloneNode(true);
        var vb = vf.querySelector(".gallery-item");
        var vi = vf.querySelector("img");
        var vc = vf.querySelector(".gallery-cap");
        if (vb) vb.setAttribute("data-video", videoRef(m));
        applyPoster(vi, m, m.title || m.caption);
        if (vc) vc.textContent = m.caption || "";
        grid.appendChild(vf);
        return;
      }

      if (m.type === "embed") {
        var ed = document.createElement("div");
        ed.className = "gallery-item gallery-item--embed";
        var ifr = document.createElement("iframe");
        ifr.setAttribute("src", m.src);
        ifr.setAttribute("title", m.title ? plain(m.title) : "Embedded content");
        ifr.setAttribute("loading", "lazy");
        ifr.setAttribute("allowfullscreen", "");
        ed.appendChild(ifr);
        if (m.caption) {
          var ecap = document.createElement("span");
          ecap.className = "gallery-cap";
          ecap.textContent = m.caption;
          ed.appendChild(ecap);
        }
        grid.appendChild(ed);
        return;
      }

      if (!tplI) return;
      var gf = tplI.content.cloneNode(true);
      var gb = gf.querySelector(".gallery-item");
      var gi = gf.querySelector("img");
      var gc = gf.querySelector(".gallery-cap");
      var thumb = m.thumbnail || m.source || "assets/img/placeholder.svg";
      if (gb) {
        gb.setAttribute("data-media-id", m.id || "");
        gb.setAttribute("data-src", m.source || thumb);
        gb.setAttribute("data-preview", thumb);
        gb.setAttribute("data-full-src", m.fullUrl || "");
        gb.setAttribute("data-fallback-src", m.fallbackUrl || "");
        if (m.ratio) gb.setAttribute("data-aspect", m.ratio);
        if (m.type === "missing") gb.classList.add("is-missing");
      }
      if (gi) {
        gi.setAttribute("src", thumb);
        gi.setAttribute("alt", plain(m.alt || m.caption) || "Photo");
        gi.setAttribute("loading", "lazy");
        gi.setAttribute("decoding", "async");
        if (m.width) gi.setAttribute("width", m.width);
        if (m.height) gi.setAttribute("height", m.height);
      }
      if (gc) gc.textContent = m.type === "missing" ? "Media unavailable" : (m.caption || "");
      grid.appendChild(gf);
    });

    // Deep link: gallery.html?photo=<src> opens that photo in the lightbox.
    var photoParam = new URLSearchParams(window.location.search).get("photo");
    if (photoParam) {
      var match = null;
      $all(".gallery-item", grid).forEach(function (el) {
        if (!match && (el.getAttribute("data-src") === photoParam ||
          el.getAttribute("data-media-id") === photoParam)) match = el;
      });
      if (match) window.setTimeout(function () { match.click(); }, 0);
    }
  }

  function renderProjectGrid(projects, site) {
    var grid = $("#project-grid");
    if (!grid) return;

    // Let the PDF exporter wire up the "Export all featured" button.
    document.dispatchEvent(new CustomEvent("projects:rendered", {
      detail: { projects: projects, site: site || null }
    }));

    if (!projects.length) {
      grid.innerHTML = '<p class="empty-state" style="grid-column:1/-1;">No projects yet. Add some in data/projects.json.</p>';
      return;
    }

    var currentFilter = "All";

    function applyFilter() {
      $all(".card", grid).forEach(function (card) {
        var cardTags = (card.getAttribute("data-tags") || "").split("|");
        card.style.display = (currentFilter === "All" || cardTags.indexOf(currentFilter) !== -1) ? "" : "none";
      });
    }

    // Always shown in my ranking order: ascending by id.
    projects.slice().sort(byId).forEach(function (p) {
      var n = cardNode(p);
      if (n) grid.appendChild(n);
    });

    var bar = $("#filter-bar");
    if (bar) {
      var seen = {}, tags = [];
      projects.forEach(function (p) {
        (p.tags || []).forEach(function (t) { if (!seen[t]) { seen[t] = true; tags.push(t); } });
      });
      tags.sort();
      ["All"].concat(tags).forEach(function (t, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "filter-btn";
        b.setAttribute("data-filter", t);
        b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
        b.textContent = t;
        bar.appendChild(b);
      });
      bar.addEventListener("click", function (e) {
        var btn = e.target.closest(".filter-btn");
        if (!btn) return;
        $all(".filter-btn", bar).forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
        btn.setAttribute("aria-pressed", "true");
        currentFilter = btn.getAttribute("data-filter");
        applyFilter();
      });
    }

  }

  function renderProjectDetail(projects, site) {
    var params = new URLSearchParams(window.location.search);
    var id = params.get("id");
    var p = projects.filter(function (x) { return String(x.id) === String(id); })[0];

    var titleEl = $("#project-title");
    var metaEl = $("#project-meta");
    var descEl = $("#project-description");
    var imgWrap = $("#project-images");
    var linkWrap = $("#project-links");

    if (!p) {
      if (titleEl) titleEl.textContent = "Project not found";
      if (descEl) descEl.innerHTML = '<p class="empty-state">Project not found. <a href="projects.html">Back to all projects</a>.</p>';
      return;
    }

    document.title = (plain(p.title) || "Project") + " — Derek Han";
    if (titleEl) titleEl.innerHTML = p.title || "Project";

    if (metaEl) {
      metaEl.innerHTML = "";
      if (p.date) {
        var d = document.createElement("span");
        d.textContent = p.date;
        metaEl.appendChild(d);
      }
      (p.tags || []).forEach(function (t) {
        var dot = document.createElement("span");
        dot.className = "dot";
        dot.textContent = "•";
        metaEl.appendChild(dot);
        var s = document.createElement("span");
        s.className = "tag";
        s.textContent = t;
        metaEl.appendChild(s);
      });
    }

    if (imgWrap) {
      // Each entry is an image (path or object) or a YouTube video object.
      var raw = (p.images && p.images.length) ? p.images : (p.thumbnail ? [p.thumbnail] : []);
      var tplImg = document.getElementById("tpl-detail-image");
      var tplVid = document.getElementById("tpl-detail-video");
      if (raw.length === 1) imgWrap.classList.add("project-gallery--single");
      raw.forEach(function (item) {
        var m = mediaInfo(item);

        if (m.type === "embed") {
          var tplE = document.getElementById("tpl-detail-embed");
          if (!tplE) return;
          var ef = tplE.content.cloneNode(true);
          var fr = ef.querySelector("iframe");
          var ecap = ef.querySelector("figcaption");
          if (fr) {
            fr.setAttribute("src", m.src);
            if (m.title) fr.setAttribute("title", plain(m.title));
            if (m.height) fr.style.height = m.height;
          }
          if (ecap) {
            if (m.caption) ecap.textContent = m.caption;
            else ecap.parentNode && ecap.parentNode.removeChild(ecap);
          }
          imgWrap.appendChild(ef);
          return;
        }

        if (m.type === "video") {
          if (window.SiteMedia) {
            var mediaBtn = window.SiteMedia.createVideoButton(m, { className: "video-embed" });
            if (mediaBtn) {
              var mediaFig = document.createElement("figure");
              mediaFig.className = "project-figure project-figure--video";
              mediaFig.appendChild(mediaBtn);
              if (m.caption) {
                var mediaCap = document.createElement("figcaption");
                mediaCap.textContent = m.caption;
                mediaFig.appendChild(mediaCap);
              }
              imgWrap.appendChild(mediaFig);
              return;
            }
          }
          if (!tplVid) return;
          var vf = tplVid.content.cloneNode(true);
          var vbtn = vf.querySelector(".video-embed");
          var vimg = vf.querySelector("img");
          var vcap = vf.querySelector("figcaption");
          if (vbtn) vbtn.setAttribute("data-video", videoRef(m));
          applyPoster(vimg, m, m.title || m.caption || p.title);
          if (vcap) {
            if (m.caption) vcap.textContent = m.caption;
            else vcap.parentNode && vcap.parentNode.removeChild(vcap);
          }
          imgWrap.appendChild(vf);
          return;
        }

        if (!tplImg) return;
        var frag = tplImg.content.cloneNode(true);
        var fig = frag.querySelector("[data-lightbox]");
        var el = frag.querySelector("img");
        var cap = frag.querySelector("figcaption");
        var thumb = m.thumbnail || m.source || "assets/img/placeholder.svg";
        if (el) {
          el.setAttribute("src", thumb);
          el.setAttribute("alt", plain(m.alt || m.caption || p.title) || "Project image");
          el.setAttribute("loading", "lazy");
          el.setAttribute("decoding", "async");
          if (m.width) el.setAttribute("width", m.width);
          if (m.height) el.setAttribute("height", m.height);
        }
        if (fig) {
          fig.setAttribute("data-media-id", m.id || "");
          fig.setAttribute("data-src", m.source || thumb);
          fig.setAttribute("data-preview", thumb);
          fig.setAttribute("data-full-src", m.fullUrl || "");
          fig.setAttribute("data-fallback-src", m.fallbackUrl || "");
          if (m.ratio) fig.setAttribute("data-aspect", m.ratio);
          fig.setAttribute("data-caption", plain(m.caption || ""));
          if (m.type === "missing") fig.classList.add("is-missing");
        }
        if (cap) {
          if (m.type === "missing") cap.textContent = "Media unavailable";
          else if (m.caption) cap.textContent = m.caption;
          else cap.parentNode && cap.parentNode.removeChild(cap);
        }
        imgWrap.appendChild(frag);
      });
      // Arrows only make sense with more than one item.
      $all(".project-gallery-nav").forEach(function (btn) { btn.hidden = raw.length <= 1; });
    }

    if (descEl) {
      var desc = p.description;
      descEl.innerHTML = Array.isArray(desc) ? desc.join("") : (desc || "");
    }

    if (linkWrap && p.links && p.links.length) {
      var tplLink = document.getElementById("tpl-detail-link");
      p.links.forEach(function (l) {
        if (!tplLink) return;
        var frag = tplLink.content.cloneNode(true);
        var a = frag.querySelector("a");
        if (a) {
          a.setAttribute("href", l.url || "#");
          a.textContent = l.label || "Link";
          if (l.download) {
            a.setAttribute("download", typeof l.download === "string" ? l.download : "");
          }
        }
        linkWrap.appendChild(frag);
      });
    }

    renderProjectSidebar(p, descEl);

    // Let the PDF exporter know the project is ready (and give it the data so
    // it does not need to fetch the JSON again).
    document.dispatchEvent(new CustomEvent("project:rendered", {
      detail: { project: p, site: site || null, projects: projects }
    }));
  }

  /* ---------- Project sidebar: details, table of contents, highlights ---------- */
  function buildToc(descEl) {
    var nav = document.getElementById("project-toc");
    var list = document.getElementById("project-toc-list");
    if (!nav || !list || !descEl) return;
    list.innerHTML = "";
    var used = {};
    var count = 0;
    Array.prototype.slice.call(descEl.querySelectorAll("h2, h3")).forEach(function (h) {
      var text = (h.textContent || "").trim();
      if (!text) return;
      var base = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || ("section-" + (count + 1));
      var id = base, n = 1;
      while (used[id]) { id = base + "-" + (++n); }
      used[id] = true;
      h.id = id;
      var li = document.createElement("li");
      if (h.tagName === "H3") li.className = "toc-sub";
      var a = document.createElement("a");
      a.setAttribute("href", "#" + id);
      a.textContent = text;
      li.appendChild(a);
      list.appendChild(li);
      count++;
    });
    nav.hidden = count < 2;
  }

  function buildHighlights(p) {
    var section = document.getElementById("project-highlights");
    var grid = document.getElementById("project-highlights-grid");
    if (!section || !grid) return;
    var items = p.highlights || [];
    grid.innerHTML = "";
    items.forEach(function (item) {
      var m = mediaInfo(item);
      if (m.type === "embed") return;

      if (m.type === "video") {
        var vbtn = window.SiteMedia ? window.SiteMedia.createVideoButton(m, { className: "highlight-item" }) : null;
        if (vbtn) {
          vbtn.setAttribute("data-lightbox", "");
          vbtn.setAttribute("data-lightbox-set", "highlights");
          vbtn.setAttribute("data-caption", plain(m.caption || ""));
          grid.appendChild(vbtn);
          return;
        }
      }

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "highlight-item";
      btn.setAttribute("data-lightbox", "");
      btn.setAttribute("data-lightbox-set", "highlights");
      btn.setAttribute("data-caption", plain(m.caption || ""));
      var thumb = m.thumbnail || m.source || "assets/img/placeholder.svg";
      btn.setAttribute("data-media-id", m.id || "");
      btn.setAttribute("data-src", m.source || thumb);
      btn.setAttribute("data-preview", thumb);
      btn.setAttribute("data-full-src", m.fullUrl || "");
      btn.setAttribute("data-fallback-src", m.fallbackUrl || "");
      if (m.ratio) btn.setAttribute("data-aspect", m.ratio);
      if (m.type === "missing") btn.classList.add("is-missing");
      var im = document.createElement("img");
      im.setAttribute("src", thumb);
      im.setAttribute("alt", plain(m.alt || m.caption || p.title) || "Photo");
      im.loading = "lazy";
      im.decoding = "async";
      if (m.width) im.setAttribute("width", m.width);
      if (m.height) im.setAttribute("height", m.height);
      btn.appendChild(im);
      grid.appendChild(btn);
    });
    section.hidden = grid.children.length === 0;
  }

  function renderProjectSidebar(p, descEl) {
    var thumb = document.getElementById("sidebar-thumb");
    if (thumb) {
      if (p.thumbnail) {
        var thumbPath = p.thumbnail;
        thumb.setAttribute("src", window.SiteMedia ? window.SiteMedia.thumbnailForPath(thumbPath) : thumbPath);
        thumb.setAttribute("alt", plain(p.title) || "Project");
        var thumbMedia = window.SiteMedia ? window.SiteMedia.imageForSource(thumbPath) : null;
        if (thumbMedia && thumbMedia.width) {
          thumb.setAttribute("width", thumbMedia.width);
          thumb.setAttribute("height", thumbMedia.height);
        }
        thumb.hidden = false;
      } else {
        thumb.hidden = true;
      }
    }

    var dateEl = document.getElementById("sidebar-date");
    if (dateEl) dateEl.textContent = p.date || "—";

    var tagsEl = document.getElementById("sidebar-tags");
    if (tagsEl) {
      tagsEl.innerHTML = "";
      (p.tags || []).forEach(function (t) {
        var s = document.createElement("span");
        s.className = "tag";
        s.textContent = t;
        tagsEl.appendChild(s);
      });
    }

    buildToc(descEl);
    buildHighlights(p);
  }

  /* ---------- Opt-in page styles ----------
     Add "style": "tsuki" to a post's JSON (or to data/blog.json for the index)
     to switch that page to the serif reading theme in assets/css/blog.css.
     Anything else — including no "style" field — keeps the default site style. */
  function usesReadingStyle(obj) {
    var s = String((obj && obj.style) || "").trim().toLowerCase();
    return s === "tsuki" || s === "reading";
  }

  function applyPageStyle(obj) {
    var reading = usesReadingStyle(obj);
    document.body.classList.toggle("reading", reading);
    return reading;
  }

  /* ---------- Blog post page ---------- */
  function renderPostPage() {
    var params = new URLSearchParams(window.location.search);
    var slug = params.get("slug") || params.get("post");
    var titleEl = $("#post-title");
    var titleTextEl = $("#post-title-text");
    var dateEl = $("#post-date");
    var metaExtraEl = $("#post-meta-extra");
    var leadEl = $("#post-lead");
    var bodyEl = $("#post-body");
    var commentsEl = $("#comments");

    function setTitle(html) {
      if (titleTextEl) titleTextEl.innerHTML = html;
      else if (titleEl) titleEl.innerHTML = html;
    }

    function announce(found) {
      try {
        document.dispatchEvent(new CustomEvent("post:rendered", {
          detail: { slug: slug, found: found }
        }));
      } catch (e) {}
    }

    function notFound() {
      applyPageStyle(null);
      document.title = "Post not found — Derek Han";
      setTitle("Post not found");
      if (dateEl) dateEl.textContent = "";
      if (metaExtraEl) metaExtraEl.hidden = true;
      if (leadEl) leadEl.hidden = true;
      if (commentsEl) commentsEl.hidden = true;
      if (bodyEl) bodyEl.innerHTML = '<p class="empty-state">That post could not be found. <a href="blog.html">Back to the blog</a>.</p>';
      announce(false);
    }

    if (!slug) { notFound(); return; }

    return loadJSON("data/blog/" + encodeURIComponent(slug) + ".json").then(function (post) {
      var reading = applyPageStyle(post);
      var title = post.title || "Post";
      var body = post.body;
      var bodyHTML = Array.isArray(body) ? body.join("") : (body || "");
      document.title = (plain(title) || "Post") + " — Derek Han";
      setTitle(title);

      if (dateEl) {
        dateEl.textContent = post.date || "";
        dateEl.hidden = !post.date;
        if (post.date) dateEl.setAttribute("datetime", post.date);
        else dateEl.removeAttribute("datetime");
      }

      // Reading time is a small editorial touch for the reading theme only;
      // the default style keeps the original date-only meta line.
      if (metaExtraEl) {
        var words = plain(bodyHTML).trim().split(/\s+/).filter(Boolean).length;
        if (reading && words) {
          metaExtraEl.textContent = (post.date ? "· " : "") + Math.max(1, Math.round(words / 200)) + " min read";
          metaExtraEl.hidden = false;
        } else {
          metaExtraEl.textContent = "";
          metaExtraEl.hidden = true;
        }
      }

      if (leadEl) {
        if (post.lead) { leadEl.innerHTML = post.lead; leadEl.hidden = false; }
        else { leadEl.hidden = true; }
      }

      if (bodyEl) bodyEl.innerHTML = bodyHTML;
      if (commentsEl) commentsEl.hidden = false;

      var desc = document.querySelector('meta[name="description"]');
      if (desc) desc.setAttribute("content", plain(post.lead || post.summary || bodyHTML).slice(0, 160));

      announce(true);
    }).catch(function () { notFound(); });
  }

  /* ---------- Error surface ---------- */
  function showError(msg) {
    var d = document.createElement("div");
    d.className = "content-error";
    d.innerHTML = "<strong>Content could not load.</strong> " + msg +
      " Run a local server (for example, <code>python3 -m http.server 8000</code>) and open the site over http:// rather than double-clicking the file.";
    document.body.appendChild(d);
  }

  /* ---------- Boot ---------- */
  function boot() {
    var page = document.body.getAttribute("data-page");
    if (!page) return;

    var mediaReady = window.SiteMedia ? window.SiteMedia.load() : Promise.resolve();

    Promise.all([loadJSON("data/site.json"), mediaReady]).then(function (results) {
      var site = results[0];
      applySite(site);

      // Bind shared chrome (brand name / initials) on every page.
      var header = $(".site-header");
      var footer = $(".site-footer");
      if (header) bindScope(header, { site: site });
      if (footer) bindScope(footer, { site: site });

      if (page === "projects" || page === "project") {
        return loadProjects().then(function (projects) {
          if (page === "projects") renderProjectGrid(projects, site);
          else renderProjectDetail(projects, site);
        });
      }

      if (page === "home") {
        return Promise.all([loadJSON("data/home.json"), loadProjects()]).then(function (r) {
          r[0].site = site;
          bindScope(document.body, r[0]);
          renderFeatured(r[1]);
        });
      }

      if (page === "post") {
        return renderPostPage();
      }

      return loadJSON("data/" + page + ".json").then(function (data) {
        data.site = site;

        // Blog index: optional "style" opt-in (e.g. "tsuki"), default otherwise.
        if (page === "blog") applyPageStyle(data);

        // Blog index: derive each post's link from its slug.
        if (page === "blog" && Array.isArray(data.posts)) {
          data.posts.forEach(function (post) {
            if (post && !post.url && post.slug) {
              post.url = "post.html?slug=" + encodeURIComponent(post.slug);
            }
          });
        }

        bindScope(document.body, data);

        if (page === "gallery") {
          renderGalleryGrid(Array.isArray(data.images) ? data.images : []);
        }

        if (page === "blog") {
          var empty = document.getElementById("blog-empty");
          var list = document.getElementById("post-list");
          if (empty && list) {
            var hasPosts = list.querySelectorAll("li").length > 0;
            empty.hidden = hasPosts;
            list.hidden = !hasPosts;
          }
        }
      });
    }).catch(function (err) {
      showError(String(err && err.message ? err.message : err));
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
