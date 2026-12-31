/** What the stages of the street ask of the browser: here a canvas that remembers what was drawn on it, and pictures that are only their address. */
export function fakeHost() {
  const [written, strokes, fetched] = [[], [], []];
  return {
    written,
    strokes,
    fetched,
    async image(url) {
      fetched.push(url);
      return { url, width: 4, height: 4 };
    },
    canvas: (width, height) => ({
      width,
      height,
      getContext: () => ({
        fillRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() { strokes.push({ color: this.strokeStyle, wide: this.lineWidth }); },
        strokeText() {},
        strokeRect() {},
        fillText(text, x, y) { written.push({ text, x, y }); },
      }),
    }),
  };
}
