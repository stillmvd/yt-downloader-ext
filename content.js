// requests go through background.js service worker
let downloadPanel = null;

function getVideoId() {
  const url = new URL(window.location.href);
  return url.searchParams.get("v");
}

function makeEl(tag, attrs, children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "textContent") el.textContent = v;
      else if (k === "className") el.className = v;
      else if (k === "onclick") el.addEventListener("click", v);
      else el[k] = v;
    }
  }
  if (children) {
    for (const c of children) {
      if (typeof c === "string") el.appendChild(document.createTextNode(c));
      else el.appendChild(c);
    }
  }
  return el;
}

function downloadFile(videoUrl, formatId, title, btn) {
  btn.textContent = "Запуск скачивания...";
  btn.disabled = true;
  chrome.runtime.sendMessage(
    { type: "DOWNLOAD", videoUrl, formatId, title },
    (resp) => {
      if (resp && resp.ok) {
        btn.textContent = "Скачивание запущено!";
      } else {
        btn.textContent = "Ошибка: " + (resp?.error || "unknown");
        btn.disabled = false;
      }
    }
  );
}

function showPanel(state, data) {
  if (downloadPanel) downloadPanel.remove();
  downloadPanel = makeEl("div", { id: "yt-dl-panel", className: "yt-dl-panel" });

  const closeBtn = makeEl("button", {
    className: "yt-dl-close",
    textContent: "\u00D7",
    onclick: () => {
      downloadPanel.remove();
      downloadPanel = null;
    },
  });

  if (state === "loading") {
    downloadPanel.appendChild(
      makeEl("div", { className: "yt-dl-panel-header" }, [
        makeEl("span", {}, ["Загрузка форматов..."]),
        closeBtn,
      ])
    );
    downloadPanel.appendChild(
      makeEl("div", { className: "yt-dl-panel-body" }, [
        makeEl("div", { className: "yt-dl-spinner" }),
      ])
    );
  } else if (state === "formats") {
    const { formats, title } = data;
    const va = formats
      .filter((f) => f.hasVideo && f.hasAudio)
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    const vo = formats
      .filter((f) => f.hasVideo && !f.hasAudio)
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    const ao = formats.filter((f) => f.hasAudio && !f.hasVideo);

    downloadPanel.appendChild(
      makeEl("div", { className: "yt-dl-panel-header" }, [
        makeEl("span", {}, ["Скачать: " + (title || "")]),
        closeBtn,
      ])
    );
    const body = makeEl("div", { className: "yt-dl-panel-body" });

    function addSection(label, fmts, isAudio) {
      if (!fmts.length) return;
      body.appendChild(
        makeEl("div", { className: "yt-dl-section-title" }, [label])
      );
      const grid = makeEl("div", { className: "yt-dl-formats-grid" });
      for (const f of fmts) {
        const lbl = isAudio
          ? `${f.acodec || "audio"} ${f.quality || ""}`
          : `${f.height ? f.height + "p" : f.quality || "?"} ${f.fps && f.fps > 30 ? f.fps + "fps" : ""} ${f.ext || ""}`;
        const fbtn = makeEl("button", {
          className: "yt-dl-format-btn",
          textContent: lbl,
          onclick: () => {
            downloadFile(
              window.location.href,
              f.format_id,
              title || "video",
              fbtn
            );
          },
        });
        grid.appendChild(fbtn);
      }
      body.appendChild(grid);
    }

    addSection("Видео + Аудио", va, false);
    addSection("Только аудио", ao, true);

    if (!va.length && !ao.length) {
      body.appendChild(
        makeEl("div", {
          className: "yt-dl-error",
          textContent: "Нет доступных форматов.",
        })
      );
    }

    downloadPanel.appendChild(body);
  } else if (state === "error") {
    downloadPanel.appendChild(
      makeEl("div", { className: "yt-dl-panel-header" }, [
        makeEl("span", {}, ["Ошибка"]),
        closeBtn,
      ])
    );
    downloadPanel.appendChild(
      makeEl("div", { className: "yt-dl-panel-body" }, [
        makeEl("div", {
          className: "yt-dl-error",
          textContent: data.message,
        }),
      ])
    );
  }

  const target =
    document.querySelector("#below") ||
    document.querySelector("#primary-inner") ||
    document.body;
  target.prepend(downloadPanel);
}

async function handleDownloadClick() {
  if (downloadPanel && downloadPanel.parentNode) {
    downloadPanel.remove();
    downloadPanel = null;
    return;
  }
  showPanel("loading");
  chrome.runtime.sendMessage(
    { type: "GET_FORMATS", url: window.location.href },
    (data) => {
      if (chrome.runtime.lastError) {
        showPanel("error", { message: "Ошибка расширения: " + chrome.runtime.lastError.message });
        return;
      }
      if (data.error) showPanel("error", { message: data.error });
      else showPanel("formats", data);
    }
  );
}

function findOriginalDownloadButton() {
  const buttons = document.querySelectorAll(
    "ytd-download-button-renderer, button[aria-label*='кач'], button[aria-label*='ownload']"
  );
  for (const b of buttons) {
    if (b.closest("#actions") || b.closest("#menu")) return b;
  }
  const allBtns = document.querySelectorAll("#top-level-buttons-computed > *");
  for (const b of allBtns) {
    const text = b.textContent?.trim().toLowerCase() || "";
    if (text === "скачать" || text === "download") return b;
  }
  return null;
}

function createDownloadButton() {
  if (document.querySelector("#yt-dl-btn")) return;

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4");
  const polyline = document.createElementNS(svgNS, "polyline");
  polyline.setAttribute("points", "7 10 12 15 17 10");
  const line = document.createElementNS(svgNS, "line");
  line.setAttribute("x1", "12");
  line.setAttribute("y1", "15");
  line.setAttribute("x2", "12");
  line.setAttribute("y2", "3");
  svg.append(path, polyline, line);

  const btn = document.createElement("button");
  btn.id = "yt-dl-btn";
  btn.className = "yt-dl-button";
  btn.appendChild(svg);
  btn.appendChild(makeEl("span", {}, ["Скачать"]));
  btn.addEventListener("click", handleDownloadClick);

  const original = findOriginalDownloadButton();
  if (original) {
    original.style.display = "none";
    original.parentNode.insertBefore(btn, original);
  } else {
    const selectors = [
      "#top-level-buttons-computed",
      "#actions ytd-menu-renderer",
    ];
    let container = null;
    for (const sel of selectors) {
      container = document.querySelector(sel);
      if (container) break;
    }
    if (!container) return;
    container.appendChild(btn);
  }
}

function init() {
  if (!getVideoId()) return;
  const interval = setInterval(() => {
    if (
      document.querySelector("#top-level-buttons-computed") ||
      document.querySelector("#actions ytd-menu-renderer")
    ) {
      createDownloadButton();
      clearInterval(interval);
    }
  }, 500);
  setTimeout(() => clearInterval(interval), 15000);
}

init();

let lastUrl = location.href;
const observer = new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    setTimeout(() => {
      const oldBtn = document.querySelector("#yt-dl-btn");
      if (oldBtn) oldBtn.remove();
      if (downloadPanel) {
        downloadPanel.remove();
        downloadPanel = null;
      }
      init();
    }, 1000);
  }
});
observer.observe(document.body, { childList: true, subtree: true });
