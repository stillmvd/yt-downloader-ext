const SERVER = "http://127.0.0.1:18756";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_FORMATS") {
    fetch(SERVER, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: message.url }),
    })
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .catch((e) =>
        sendResponse({ error: "Сервер не запущен: " + e.message })
      );
    return true;
  }

  if (message.type === "DOWNLOAD") {
    const params = new URLSearchParams({
      url: message.videoUrl,
      format: message.formatId,
      title: message.title,
    });
    const downloadUrl = `${SERVER}/download?${params}`;
    chrome.downloads.download(
      { url: downloadUrl, saveAs: true },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({ error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, downloadId });
        }
      }
    );
    return true;
  }
});
