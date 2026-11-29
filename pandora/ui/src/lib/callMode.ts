import type { CallAction } from "./types";

/**
 * Pandora during calls (plan I2). Ice's call mode says when a call app's audio starts and stops (`ice://call/v1`, from
 * the companion bridge or the built-in engine); `settings.callAction` decides what Pandora does. Pure: the engine
 * carries out the answer.
 */

/** Pandora's own level while ducked for a call (× the volume). */
export const CALL_DUCK_GAIN = 0.25;
/** How long the duck and its return take, in seconds. */
export const CALL_DUCK_FADE_S = 0.4;

export interface CallResponse {
  pause?: boolean;
  resume?: boolean;
  /** true: lower Pandora's level; false: bring it back. */
  duck?: boolean;
}

export class CallReaction {
  private pausedForCall = false;
  private ducked = false;

  /** A call started or ended. `playing`: whether Pandora is playing right now. */
  change(active: boolean, action: CallAction, playing: boolean): CallResponse {
    if (active) {
      if (action === "pause" && playing && !this.pausedForCall) {
        this.pausedForCall = true;
        return { pause: true };
      }
      if (action === "duck" && !this.ducked) {
        this.ducked = true;
        return { duck: true };
      }
      return {};
    }
    const out: CallResponse = {};
    if (this.pausedForCall) out.resume = true;
    if (this.ducked) out.duck = false;
    this.pausedForCall = false;
    this.ducked = false;
    return out;
  }

  /** The listener pressed play or pause: their choice stands, so the end of the call won't start the music. */
  userToggled(): void {
    this.pausedForCall = false;
  }
}
