/**
 * The gait host's timing, smoothing, paw pinning and style thresholds, with
 * the measurements behind each default.
 */

/** Timing, smoothing, paw pinning and style thresholds of the host. */
export interface HostTuning {
  /** Seconds between prediction requests. */
  interval: number;
  /** Time of trajectory sample k is start + k step, seconds. */
  trajStart: number;
  trajStep: number;
  /** Time constant over which the root's own velocity gives way to the command along the trajectory, s. */
  trajBlend: number;
  /** Half life of the command smoothing, s. */
  commandHalflife: number;
  /** Half life of the seam offset when a new prediction lands, s. */
  seamHalflife: number;
  /** Contact on and off thresholds. */
  contactOn: number;
  contactOff: number;
  /** Largest distance a pinned paw may sit from the network's paw, m. */
  maxPin: number;
  /** Integral gain of the speed loop that leans the trajectory until the dog's speed meets the command, 1/s. */
  speedGain: number;
  /** Largest lean of the speed loop either way, m/s. */
  leanRange: number;
  /** Share of the network's planted paw drift the root takes over, 0 to 1. */
  plantFollow: number;
  /** Half life of the slow pull of the root toward its pinned paws, s; 0 turns it off. */
  plantHalflife: number;
  /** Half life of the low pass on the root's share of the paw drift, s. */
  followHalflife: number;
  /** Speeds (m/s) where auto style moves up from Idle, Walk, Trot. */
  walkAt: number;
  trotAt: number;
  canterAt: number;
}

// Each value is chosen for a reason given beside it.
/** The default host tuning; each value has its reason beside it in the source. */
export const DEFAULT_TUNING: HostTuning = {
  // 0.1 s: ten replans a second answer a command within one step, and each
  // prediction covers 0.5 s, so a late one still has frames to play. At
  // 0.05 s the seams between predictions moved the paws 20 percent more
  // (measured); at 0.2 s the dog stuck in a gallop at 2 m/s (measured)
  interval: 0.1,
  // the training trajectories put sample 0 about 0.25 s ahead of the root
  // and sample 15 about 0.5 s ahead (input_stats means over the mean
  // forward speed); sampling the command at 0.25 + k/60 s matches that
  trajStart: 0.25,
  trajStep: 1 / 60,
  // 0.2 s: the first samples continue the motion the dog already has, so a
  // command step does not ask the network for a velocity jump
  trajBlend: 0.2,
  // 0.15 s: a dog reaches a new trot speed in roughly half a second; a
  // shorter half life passes key taps straight through as speed steps
  commandHalflife: 0.15,
  // 0.06 s: consecutive predictions overlap by 0.4 s and differ by
  // millimeters; 94 percent of a seam is gone within 0.24 s, shorter than
  // a walking stance, so a pinned paw is not dragged by the blend
  seamHalflife: 0.06,
  // planted values sit near 1 and swing near 0. Inside a prediction a paw
  // with a value of 0.85 or more moves under 7 mm per frame, one near 0.6
  // moves 18 mm and one near 0.5 moves 33 mm (measured), so a paw pins
  // above 0.8 and lets go below 0.6
  contactOn: 0.8,
  contactOff: 0.6,
  // 0.12 m is about a quarter of the 0.45 m hip height; past that the leg
  // solve bends the limb visibly out of the network's shape
  maxPin: 0.12,
  // inside its own predictions the network's stance paws drift forward
  // about 0.08 m/s at a walk or trot (measured), so its root runs ahead of
  // its feet. The root takes over 90 percent of that drift through a 0.08 s
  // low pass, and a 0.25 s pull toward the pins removes what is left. A
  // shorter low pass doubled the frame to frame speed change of the body
  // (measured); a longer one let pinned paws slide at 1.6 m/s (measured)
  plantFollow: 0.9,
  plantHalflife: 0.25,
  followHalflife: 0.08,
  // the network's speeds come in bands (about 0.8 to 1.4, 1.9 to 2.0 and
  // 3.2 to 3.3 m/s at a plain trajectory, measured); the speed loop leans
  // the trajectory up to 2 m/s either way and reaches the command within
  // about 0.05 m/s from 0.6 to 3.5 m/s (measured). A gain of 1.5 per second
  // settles in about two seconds; 3 overshot at 2 and 3.5 m/s (measured)
  speedGain: 1.5,
  leanRange: 2,
  // the style pose barely moves the speed (measured: Walk, Trot, Canter and
  // Pace give the same speed bands); it picks the footfall pattern, so Walk
  // below 1 m/s, Trot to 2.1 m/s where the second band sits, Canter above
  walkAt: 0.15,
  trotAt: 1.0,
  canterAt: 2.1,
};
