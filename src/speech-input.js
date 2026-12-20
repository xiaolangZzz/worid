const errors = {
  "not-allowed": "请允许浏览器使用麦克风。",
  "service-not-allowed": "浏览器的语音识别服务不可用。",
  "audio-capture": "找不到可用的麦克风。",
  "no-speech": "没有听清，请再说一次。",
  network: "语音识别服务连接失败，请重试。",
  "language-not-supported": "浏览器的语音识别服务不支持普通话。",
};

export function bindSpeechInput(button, input, showFeedback) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    button.title = "此浏览器不支持语音输入";
    button.setAttribute("aria-label", button.title);
    return () => {};
  }

  let active;
  button.disabled = false;

  function finish() {
    active = undefined;
    button.setAttribute("aria-pressed", "false");
    button.title = "语音输入";
  }

  button.addEventListener("click", () => {
    if (input.disabled) return;
    if (active) {
      active.stop();
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "zh-CN";
    recognition.interimResults = false;
    recognition.continuous = false;

    let transcript = "";
    recognition.onresult = (event) => {
      if (active !== recognition) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const text = result[0].transcript.trim().replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu, "$1");
          if (text) transcript = text;
        }
      }
    };
    recognition.onerror = (event) => {
      if (active !== recognition) return;
      finish();
      if (event.error !== "aborted") showFeedback(errors[event.error] ?? "语音识别失败，请重试。", true);
      else showFeedback("");
    };
    recognition.onend = () => {
      if (active !== recognition) return;
      finish();
      if (!transcript) {
        showFeedback("没有听清，请再说一次。");
        return;
      }
      const start = input.selectionStart;
      const end = input.selectionEnd;
      const available = Math.max(0, input.maxLength - input.value.length + end - start);
      input.setRangeText(transcript.slice(0, available), start, end, "end");
      showFeedback(available ? "" : "输入已达到字数上限。");
      if (button.ownerDocument.activeElement === button) input.focus({ preventScroll: true });
    };

    try {
      recognition.start();
      active = recognition;
      button.setAttribute("aria-pressed", "true");
      button.title = "停止语音输入";
      showFeedback("正在聆听…");
    } catch {
      showFeedback("无法启动语音识别，请重试。", true);
    }
  });

  return () => {
    if (!active) return;
    const recognition = active;
    finish();
    recognition.abort();
  };
}
