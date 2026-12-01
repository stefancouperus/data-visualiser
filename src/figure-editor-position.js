// The chart uses the free side of the window as the editor moves. On narrow
// screens it uses the space above or below the controls instead.
export function positionFigureEditor(dialog, form, canvas, header, button) {
  const edge = 10;
  let x,
    y,
    stacked,
    drag,
    moved = false;
  const clamp = (n, limit) => Math.max(edge, Math.min(n, limit - edge));

  function place(nextX = x, nextY = y) {
    const w = dialog.clientWidth,
      h = dialog.clientHeight;
    const vertical = w < 660 && (w < 520 || h > 490);
    if (vertical !== stacked) {
      stacked = vertical;
      dialog.dataset.editorLayout = vertical ? "stacked" : "wide";
      nextX = nextY = undefined;
    }
    const width = form.offsetWidth,
      height = form.offsetHeight;
    x = clamp(nextX ?? w - width - edge, w - width);
    y = clamp(nextY ?? (stacked ? h - height - edge : edge), h - height);
    form.style.left = x + "px";
    form.style.top = y + "px";

    let left = edge,
      right = edge,
      top = edge,
      bottom = edge;
    if (stacked) {
      if (y + height / 2 >= h / 2) bottom = h - y + edge;
      else top = y + height + edge;
    } else if (x + width / 2 >= w / 2) right = w - x + edge;
    else left = x + width + edge;
    canvas.style.inset = [top, right, bottom, left]
      .map((n) => n + "px")
      .join(" ");
  }
  function viewport() {
    // A mobile software keyboard can shrink the visible viewport independently
    // of the CSS layout viewport. Keep the form actions reachable while typing.
    if (window.visualViewport) {
      dialog.style.setProperty(
        "--edit-vh",
        window.visualViewport.height + "px",
      );
    }
    place();
  }
  header.onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    button.focus({ preventScroll: true });
    moved = false;
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x,
      y,
    };
    // Capture on the original target so a tap on Move also produces its click.
    event.target.setPointerCapture(event.pointerId);
  };
  header.onpointermove = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX,
      dy = event.clientY - drag.startY;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    moved = true;
    place(drag.x + dx, drag.y + dy);
  };
  header.onlostpointercapture = () => {
    drag = null;
  };
  button.onclick = (event) => {
    if (event.detail && moved) return;
    if (stacked)
      place(
        x,
        y + form.offsetHeight / 2 < dialog.clientHeight / 2
          ? dialog.clientHeight
          : edge,
      );
    else
      place(
        x + form.offsetWidth / 2 < dialog.clientWidth / 2
          ? dialog.clientWidth
          : edge,
        y,
      );
  };
  const arrows = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  button.onkeydown = (event) => {
    if (!arrows[event.key]) return;
    event.preventDefault();
    const [dx, dy] = arrows[event.key];
    place(x + dx * 32, y + dy * 32);
  };
  viewport();
  const observer = new ResizeObserver(() => place());
  observer.observe(form);
  observer.observe(dialog);
  window.visualViewport?.addEventListener("resize", viewport);
  return () => {
    observer.disconnect();
    window.visualViewport?.removeEventListener("resize", viewport);
    if (!dialog.open || dialog.contains(form)) {
      dialog.style.removeProperty("--edit-vh");
      delete dialog.dataset.editorLayout;
    }
  };
}
