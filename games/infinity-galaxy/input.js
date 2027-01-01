export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.fire = false;
    this.stick = { x: 0, y: 0 };
    this.drag = null;
    addEventListener("keydown", (e) => {
      if (
        document.querySelector("dialog[open]") ||
        e.target.closest("select,input")
      )
        return;
      if (
        ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
          e.code,
        )
      )
        e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    const clear = () => {
      this.keys.clear();
      this.fire = false;
      this.stick.x = this.stick.y = 0;
      this.drag = null;
    };
    addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.fire = true;
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.drag?.id !== e.pointerId) return;
      this.stick.x = Math.max(-1, Math.min(1, (e.clientX - this.drag.x) / 100));
      this.stick.y = Math.max(-1, Math.min(1, (e.clientY - this.drag.y) / 100));
    });
    const release = () => {
      this.fire = false;
      this.stick.x = this.stick.y = 0;
      this.drag = null;
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("lostpointercapture", release);
    for (const b of document.querySelectorAll("[data-key]")) {
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.keys.add(b.dataset.key);
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
        b.addEventListener(type, () => this.keys.delete(b.dataset.key));
    }
  }
  has(k) {
    return this.keys.has(k);
  }
  sample() {
    const g = navigator.getGamepads?.()[0];
    const axis = (i) => (Math.abs(g?.axes[i] || 0) > 0.15 ? g.axes[i] : 0);
    return {
      yaw:
        (this.has("ArrowLeft") ? 1 : 0) -
        (this.has("ArrowRight") ? 1 : 0) -
        this.stick.x -
        axis(0),
      pitch:
        (this.has("ArrowUp") ? 1 : 0) -
        (this.has("ArrowDown") ? 1 : 0) -
        this.stick.y -
        axis(1),
      roll: (this.has("KeyQ") ? 1 : 0) - (this.has("KeyE") ? 1 : 0),
      strafe: (this.has("KeyD") ? 1 : 0) - (this.has("KeyA") ? 1 : 0),
      throttle:
        this.has("KeyW") || g?.buttons[7]?.pressed
          ? 1
          : this.has("KeyS")
            ? -0.5
            : 0,
      boost:
        this.has("ShiftLeft") ||
        this.has("ShiftRight") ||
        g?.buttons[0]?.pressed,
      fire: this.fire || this.has("Space") || g?.buttons[5]?.pressed,
    };
  }
}
