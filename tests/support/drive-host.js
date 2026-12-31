/** What the stages of the street ask of the browser: here a canvas that remembers what was written on it. */
export function fakeHost() {
  const written = [];
  return {
    written,
    canvas: (width, height) => ({
      width,
      height,
      getContext: () => ({
        fillRect() {},
        fillText(text, x, y) { written.push({ text, x, y }); },
      }),
    }),
  };
}
