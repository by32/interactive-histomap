/** Watches how long frames take, and says how many steps of the picture to give up. */
export class Pace {
  private frames: number[] = []
  private last = -1
  private spent = 0

  /** Forget what was measured: the page was hidden, or has just been changed. */
  restart() {
    this.frames.length = 0
    this.last = -1
    this.spent = 0
  }

  /**
   * Call once a frame with the time in milliseconds. The middle frame decides:
   * a graphics driver can spend seconds building its shaders as the page opens,
   * and one long wait must not cost a fast machine its detail.
   */
  frame(now: number): 0 | 1 | 3 {
    if (this.last >= 0) {
      this.frames.push(now - this.last)
      this.spent += now - this.last
    }
    this.last = now
    if (this.frames.length < 120 && (this.spent < 4000 || this.frames.length < 7)) return 0
    const middle = this.frames.sort((a, b) => a - b)[this.frames.length >> 1]
    this.restart()
    return middle > 110 ? 3 : middle > 37 ? 1 : 0
  }
}
