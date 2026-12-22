import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/**
 * Draws only when something changed. Nothing in these scenes moves by itself, so a loop that runs all the time
 * keeps the processor busy, and drains a laptop, to show the same picture again.
 * Turning the camera is noticed here; whoever changes the scene or the size calls `redraw`.
 */
export function renderOnDemand(controls: Pick<OrbitControls, "update" | "addEventListener" | "removeEventListener">, draw: () => void) {
  let frame = 0;
  const step = () => {
    frame = 0;
    // The camera glides on for a moment after the hand lets go; `update` says whether it still moves.
    const gliding = controls.update();
    draw();
    if (gliding) redraw();
  };
  const redraw = () => { if (!frame) frame = requestAnimationFrame(step); };
  controls.addEventListener("change", redraw);
  redraw();
  return { redraw, stop: () => { cancelAnimationFrame(frame); frame = -1; controls.removeEventListener("change", redraw); } };
}
