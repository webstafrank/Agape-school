/**
 * Pure state for the hero background video (HeroBackgroundVideo). Two <video>
 * slots: the front one is on screen, the back one holds the next clip. To move
 * on, the back slot starts playing; once it really plays, it becomes the front
 * and fades in on top of the old clip (a crossfade with no empty gap), and the
 * old slot is "settled" (hidden, then loaded with the following clip).
 */

export type ClipId = number;
export type Slot = 0 | 1;

/** The clip after `current` in `ids`, wrapping around; the first one if `current` is unknown. */
export function nextClip(ids: readonly ClipId[], current: ClipId | null): ClipId | null {
  if (ids.length === 0) return null;
  const i = current === null ? -1 : ids.indexOf(current);
  return ids[(i + 1) % ids.length];
}

/**
 * `current` if it can still play; otherwise the next playable clip after it in
 * the admin's order (`all`), or the first playable one if `current` is no longer
 * listed at all (the list changed). Null when nothing can play.
 */
export function resolveClip(
  all: readonly ClipId[],
  playable: readonly ClipId[],
  current: ClipId | null,
): ClipId | null {
  if (current !== null && playable.includes(current)) return current;
  const start = current === null ? -1 : all.indexOf(current);
  for (let k = 1; k <= all.length; k++) {
    const id = all[(start + k) % all.length];
    if (playable.includes(id)) return id;
  }
  return null;
}

export type HeroVideoState = {
  front: Slot; // which slot is on screen
  frontId: ClipId | null; // clip in the front slot (null until the first one plays)
  readyId: ClipId | null; // clip the front slot has actually played
  oldId: ClipId | null; // clip under the fade-in, kept until "settled"
  fading: boolean;
  wantNext: boolean; // time to move on: the back slot should start playing
  started: boolean; // some clip has really played (shows the Pause button)
  paused: boolean; // the visitor pressed Pause
  blocked: boolean; // the browser refused autoplay: give up on video entirely
  failed: ClipId[];
};

export const initialHeroVideoState: HeroVideoState = {
  front: 0,
  frontId: null,
  readyId: null,
  oldId: null,
  fading: false,
  wantNext: false,
  started: false,
  paused: false,
  blocked: false,
  failed: [],
};

export type HeroVideoAction =
  | { type: "playing"; slot: Slot; id: ClipId } // a slot fired `playing`
  | { type: "next" } // clip ended or ran its time
  | { type: "settled" } // the crossfade has finished
  | { type: "failed"; id: ClipId }
  | { type: "blocked" }
  | { type: "togglePause" };

export function heroVideoReducer(state: HeroVideoState, action: HeroVideoAction): HeroVideoState {
  switch (action.type) {
    case "playing":
      if (action.slot === state.front) {
        return { ...state, frontId: action.id, readyId: action.id, started: true };
      }
      if (!state.wantNext) return state;
      // The back slot is playing: bring it to the front and crossfade.
      return {
        ...state,
        front: action.slot,
        oldId: state.frontId,
        frontId: action.id,
        readyId: action.id,
        fading: true,
        wantNext: false,
      };
    case "next":
      return state.wantNext ? state : { ...state, wantNext: true };
    case "settled":
      return { ...state, fading: false, oldId: null };
    case "failed":
      return state.failed.includes(action.id) ? state : { ...state, failed: [...state.failed, action.id] };
    case "blocked":
      return { ...state, blocked: true };
    case "togglePause":
      return { ...state, paused: !state.paused };
  }
}
