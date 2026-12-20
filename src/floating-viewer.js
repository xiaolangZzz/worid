export function bindFloatingViewer({ viewer, canvas, fullscreenButton, onWindowChange, showStatus }) {
  const pictureInPicture = window.documentPictureInPicture;
  if (!pictureInPicture || window !== window.top) return;

  const button = document.getElementById("floating-window");
  const label = document.getElementById("floating-window-label");
  const standby = document.getElementById("floating-standby");
  const restoreButton = document.getElementById("restore-viewer");
  let floatingWindow;
  button.hidden = false;

  restoreButton.addEventListener("click", () => floatingWindow?.close());
  button.addEventListener("click", async () => {
    if (floatingWindow) {
      floatingWindow.close();
      return;
    }

    button.disabled = true;
    try {
      floatingWindow = await pictureInPicture.requestWindow({ width: 560, height: 380 });
      floatingWindow.addEventListener("pagehide", () => {
        floatingWindow = undefined;
        standby.before(viewer);
        standby.hidden = true;
        fullscreenButton.hidden = false;
        label.textContent = "置顶小窗";
        onWindowChange(window);
        canvas.focus({ preventScroll: true });
      }, { once: true });

      const floatingDocument = floatingWindow.document;
      floatingDocument.title = document.title;
      floatingDocument.documentElement.lang = document.documentElement.lang;
      const base = floatingDocument.createElement("base");
      base.href = document.baseURI;
      const stylesheet = floatingDocument.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = new URL("../styles.css", import.meta.url).href;
      floatingDocument.head.append(base, stylesheet);
      floatingDocument.body.append(viewer);
      fullscreenButton.hidden = true;
      label.textContent = "移回主页面";
      standby.hidden = false;
      onWindowChange(floatingWindow);
      canvas.focus({ preventScroll: true });
    } catch (error) {
      floatingWindow?.close();
      console.error(error);
      showStatus("无法打开置顶小窗。", 3500);
    } finally {
      button.disabled = false;
    }
  });
}
