/** Square crop: drag to move, slider, wheel or pinch to zoom, arrow keys to nudge. */
export class Cropper {
  private g: CanvasRenderingContext2D;
  private zoom = 1;
  private cx: number;
  private cy: number;
  private touched = false;
  private points = new Map<number, { x: number; y: number }>();

  constructor(private canvas: HTMLCanvasElement, private img: HTMLCanvasElement, private slider: HTMLInputElement) {
    this.g = canvas.getContext('2d')!;
    this.cx = img.width / 2; this.cy = img.height / 2;
    slider.value = '0';
    slider.oninput = () => { this.touched = true; this.zoom = 6 ** (+slider.value / 100); this.draw(); };
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); this.points.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
    canvas.onpointerup = canvas.onpointercancel = e => { this.points.delete(e.pointerId); };
    canvas.onpointermove = e => {
      const p = this.points.get(e.pointerId);
      if (!p) return;
      const other = [...this.points].find(([id]) => id !== e.pointerId)?.[1];
      if (other) this.setZoom(this.zoom * (Math.hypot(e.clientX - other.x, e.clientY - other.y) / (Math.hypot(p.x - other.x, p.y - other.y) || 1)));
      const k = (this.side / canvas.clientWidth) / this.points.size;
      this.move((p.x - e.clientX) * k, (p.y - e.clientY) * k);
      p.x = e.clientX; p.y = e.clientY;
    };
    canvas.onwheel = e => { e.preventDefault(); this.setZoom(this.zoom * Math.exp(-e.deltaY / 500)); };
    canvas.onkeydown = e => {
      const s = this.side / 20, d = ({ ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] } as Record<string, [number, number]>)[e.key];
      if (d) { e.preventDefault(); this.move(...d); }
    };
    this.draw();
  }

  private get side() { return Math.min(this.img.width, this.img.height) / this.zoom; }
  private move(x: number, y: number) { this.touched = true; this.cx += x; this.cy += y; this.draw(); }
  private setZoom(z: number) { this.touched = true; this.zoom = Math.max(1, Math.min(6, z)); this.slider.value = String((Math.log(this.zoom) / Math.log(6)) * 100); this.draw(); }

  /** Frames a face, unless the person has already started cropping. `box` is in 0..1 of the image. */
  frame(box: { x: number; y: number; w: number; h: number }) {
    if (this.touched) return;
    const { width: w, height: h } = this.img;
    this.cx = (box.x + box.w / 2) * w; this.cy = (box.y + box.h / 2) * h;
    this.setZoom(Math.min(w, h) / (box.h * h * 1.95));
    this.touched = false;
  }

  render(size: number): HTMLCanvasElement {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!, s = this.side;
    c.width = c.height = size; g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
    g.drawImage(this.img, this.cx - s / 2, this.cy - s / 2, s, s, 0, 0, size, size);
    return c;
  }

  draw() {
    const s = this.side, c = this.canvas, { width: w, height: h } = this.img;
    this.cx = Math.max(s / 2, Math.min(w - s / 2, this.cx)); this.cy = Math.max(s / 2, Math.min(h - s / 2, this.cy));
    c.width = c.height = Math.round(c.clientWidth * Math.min(devicePixelRatio || 1, 2)) || 600;
    this.g.imageSmoothingQuality = 'high';
    this.g.drawImage(this.img, this.cx - s / 2, this.cy - s / 2, s, s, 0, 0, c.width, c.width);
  }
}
