// What is being shared right now. The broadcaster needs it when the window can no longer tell.
module.exports = {
  source: null,
  program: 0,
  // Asked anew each time, because monitors can be moved, added or unplugged meanwhile.
  get picture() {
    return this.source && require('./displays.cjs').placeOf(this.source)
  },
}
