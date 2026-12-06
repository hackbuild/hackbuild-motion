//! The leg oscillator: a stride phase, one phase per leg pulled toward its
//! table offset, stance while the leg phase is under the duty factor, and a
//! minimum jerk swing to a predicted landing spot.

use crate::froude::{FroudeSelector, FroudeThresholds};
use crate::table::{GaitTable, blend_offsets, quadruped};
use alloc::vec::Vec;
use organic::Rng;
use organic::curve::minimum_jerk;
use organic::math::{clamp, frac, lerp, wrap_half};

/// A leg's rest geometry in the body frame (x to the body's left, z
/// forward), measured from the rig's rest pose.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LegSpec {
    /// Nominal foot spot under the body, meters.
    pub x: f64,
    pub z: f64,
    /// Toe height above the ground at rest.
    pub toe: f64,
    /// Front legs lift 15 percent higher.
    pub front: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Foot {
    pub x: f64,
    /// Height above the ground.
    pub y: f64,
    pub z: f64,
    pub stance: bool,
    pub phase: f64,
    /// Progress through the current swing, 0 to 1.
    pub swing: f64,
    lift: [f64; 2],
    land: [f64; 2],
    step: Option<(f64, [f64; 2])>,
}

/// The body's motion this frame.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct BodyMotion {
    pub x: f64,
    pub z: f64,
    pub yaw: f64,
    /// Forward speed, meters per second.
    pub v: f64,
    /// Turn rate, radians per second.
    pub w: f64,
    /// Sum of posture weights (sit, down, bow, reach): above 0.2 the legs stay put.
    pub posed: f64,
}

#[derive(Clone, Debug)]
pub struct GaitParams {
    /// Leg length used for the Froude number.
    pub leg_length: f64,
    /// A stance foot left this far behind its nominal spot lifts at once.
    pub relift: f64,
    /// Standing step duration in seconds.
    pub step_time: f64,
    /// A standing foot this far off its spot steps back.
    pub step_threshold: f64,
    /// Swing height scale; tables are written for a leg about 0.4 m long.
    pub clearance_scale: f64,
    /// Swings and standing steps ease by smoothstep instead of minimum jerk.
    pub smoothstep: bool,
}

impl GaitParams {
    pub fn for_leg(leg_length: f64) -> Self {
        let k = leg_length / 0.4;
        GaitParams {
            leg_length,
            relift: 0.55 * k,
            step_time: 0.26,
            step_threshold: 0.06 * k,
            clearance_scale: k,
            smoothstep: false,
        }
    }
}

pub struct Gait {
    pub legs: Vec<LegSpec>,
    pub feet: Vec<Foot>,
    pub tables: Vec<GaitTable>,
    pub weights: Vec<f64>,
    pub froude: FroudeSelector,
    pub params: GaitParams,
    pub phase: f64,
    pub standing: bool,
    pub freq: f64,
    pub duty: f64,
    pub clearance: f64,
    /// Per leg posture offsets (x, z) added to the nominal spots.
    pub offsets: Vec<[f64; 2]>,
    /// The caller's gait mix, one weight per table, in place of the
    /// Froude choice; `None` lets speed choose.
    pub fixed_weights: Option<Vec<f64>>,
    offs: Vec<f64>,
}

/// Swing easing: minimum jerk, or smoothstep when `smooth`.
fn ease(smooth: bool, t: f64) -> f64 {
    if smooth {
        let t = clamp(t, 0.0, 1.0);
        t * t * (3.0 - 2.0 * t)
    } else {
        minimum_jerk(t)
    }
}

/// Body frame point to world: yaw 0 faces +Z, x is the body's left.
pub fn to_world(x: f64, z: f64, bx: f64, bz: f64, yaw: f64) -> [f64; 2] {
    let c = libm::cos(yaw);
    let s = libm::sin(yaw);
    [bx + c * x + s * z, bz - s * x + c * z]
}

impl Gait {
    /// A quadruped gait (LF RF LH RH) with the default dog tables and Froude thresholds.
    pub fn quadruped(legs: Vec<LegSpec>, leg_length: f64) -> Self {
        Gait::new(
            legs,
            quadruped(),
            FroudeThresholds::default(),
            0.35,
            GaitParams::for_leg(leg_length),
        )
    }

    pub fn new(
        legs: Vec<LegSpec>,
        tables: Vec<GaitTable>,
        thresholds: FroudeThresholds,
        pace_bias: f64,
        params: GaitParams,
    ) -> Self {
        let n = legs.len();
        let mut weights = alloc::vec![0.0; tables.len()];
        weights[0] = 1.0;
        let feet = legs
            .iter()
            .map(|l| Foot {
                x: l.x,
                y: l.toe,
                z: l.z,
                stance: true,
                ..Default::default()
            })
            .collect();
        Gait {
            legs,
            feet,
            tables,
            weights,
            froude: FroudeSelector::new(thresholds, pace_bias),
            params,
            phase: 0.0,
            standing: true,
            freq: 0.0,
            duty: 0.64,
            clearance: 0.0,
            offsets: alloc::vec![[0.0; 2]; n],
            fixed_weights: None,
            offs: alloc::vec![0.0; n],
        }
    }

    /// Places every foot on its nominal spot for a body at `x z yaw`.
    pub fn reset(&mut self, x: f64, z: f64, yaw: f64) {
        for i in 0..self.legs.len() {
            let n = self.nominal(i, x, z, yaw);
            let f = &mut self.feet[i];
            *f = Foot {
                x: n[0],
                y: self.legs[i].toe,
                z: n[1],
                stance: true,
                ..Default::default()
            };
        }
        self.standing = true;
        self.phase = 0.0;
    }

    /// World nominal spot of leg `i` for a body at `x z yaw`.
    pub fn nominal(&self, i: usize, x: f64, z: f64, yaw: f64) -> [f64; 2] {
        let l = &self.legs[i];
        to_world(
            l.x + self.offsets[i][0],
            l.z + self.offsets[i][1],
            x,
            z,
            yaw,
        )
    }

    /// Stands with each foot at `feet[i]` (world x z), as another source
    /// (a network, a clip) left them: every foot planted, no step under way.
    pub fn place(&mut self, feet: &[[f64; 2]]) {
        for (i, f) in self.feet.iter_mut().enumerate() {
            let p = feet.get(i).copied().unwrap_or([f.x, f.z]);
            *f = Foot {
                x: p[0],
                y: self.legs[i].toe,
                z: p[1],
                stance: true,
                phase: f.phase,
                ..Default::default()
            };
        }
        self.standing = true;
    }

    fn weights_for(&mut self, v: f64, rng: &mut dyn Rng) {
        // the Froude state runs under a fixed mix too, so it is current when the mix is released
        if self.tables.len() == 5 {
            let w = self.froude.update(v, self.params.leg_length, rng);
            self.weights.copy_from_slice(&w);
        } else {
            // other leg counts: pick the table by speed in order, blended linearly
            let k = clamp(v / 1.5, 0.0, 1.0) * (self.tables.len() - 1) as f64;
            for (i, w) in self.weights.iter_mut().enumerate() {
                *w = (1.0 - libm::fabs(k - i as f64)).max(0.0);
            }
        }
        // the caller's mix, missing, negative and non finite entries taken as 0 and the rest
        // scaled to sum to 1; a mix with nothing left keeps the speed choice
        if let Some(w) = &self.fixed_weights {
            let at = |i: usize| w.get(i).copied().filter(|x| x.is_finite() && *x > 0.0);
            let sum: f64 = (0..self.weights.len()).filter_map(at).sum();
            if sum > 0.0 && sum.is_finite() {
                for (i, x) in self.weights.iter_mut().enumerate() {
                    *x = at(i).unwrap_or(0.0) / sum;
                }
            }
        }
    }

    /// The common motor state of this oscillator.
    pub fn motor_state(&self) -> crate::motor::MotorState {
        crate::motor::MotorState {
            source: crate::motor::MotorSource::Procedural,
            phase: self.feet.first().map_or(self.phase, |f| f.phase),
            duty: self.duty,
            stride_frequency: if self.standing { 0.0 } else { self.freq },
            contacts: self.feet.iter().map(|f| f.stance).collect(),
        }
    }

    /// Advances one frame. Returns a bit per leg that touched down.
    pub fn update(&mut self, dt: f64, body: BodyMotion, rng: &mut dyn Rng) -> u32 {
        // a frame clock can step back (an animation frame stamped before the last read); time never runs backward here
        let dt = if dt > 0.0 { dt } else { 0.0 };
        let smooth = self.params.smoothstep;
        let v = libm::fabs(body.v);
        let n = self.legs.len();
        self.weights_for(v, rng);
        let mut f = 0.0;
        let mut duty = 0.0;
        let mut clr = 0.0;
        for (t, w) in self.tables.iter().zip(&self.weights) {
            f += w * t.frequency(v, body.w);
            duty += w * t.duty;
            clr += w * t.clearance;
        }
        clr *= self.params.clearance_scale;
        self.freq = f;
        self.duty = duty;
        self.clearance = clr;
        blend_offsets(&self.tables, &self.weights, &mut self.offs);
        let activity = clamp((v + libm::fabs(body.w) * 0.25) / 0.06, 0.0, 1.0);
        let mut touch = 0u32;
        // a standing step in progress finishes before the stride starts, so
        // no foot is marked stance while it is still in the air
        let stepping = self.feet.iter().any(|f| f.step.is_some());
        if self.standing && activity > 0.5 && body.posed < 0.2 && !stepping {
            // start the stride with the leg furthest from its spot
            self.standing = false;
            let mut worst = 0.0;
            let mut wi = 0;
            for i in 0..n {
                let s = self.nominal(i, body.x, body.z, body.yaw);
                let e = libm::hypot(self.feet[i].x - s[0], self.feet[i].z - s[1]);
                if e > worst {
                    worst = e;
                    wi = i;
                }
            }
            self.phase = frac(duty + 0.01 - self.offs[wi]);
            for i in 0..n {
                let ft = &mut self.feet[i];
                ft.phase = frac(self.phase + self.offs[i]);
                ft.stance = ft.phase < duty;
                // a foot whose phase wraps in its first frame lands where it is
                ft.lift = [ft.x, ft.z];
                ft.land = [ft.x, ft.z];
                ft.step = None;
            }
        } else if !self.standing && activity < 0.08 && self.feet.iter().all(|f| f.stance) {
            self.standing = true;
        }
        if !self.standing {
            self.phase = frac(self.phase + f * dt);
            let (s, c) = (libm::sin(body.yaw), libm::cos(body.yaw));
            let vw = [s * body.v, c * body.v];
            let fz = f.max(0.5);
            // stopping: no new swings start; swinging feet finish and land,
            // then the body stands (a plain oscillator never has every foot
            // down at once in a walk, whose swings overlap)
            let stopping = activity < 0.08;
            for i in 0..n {
                if stopping && self.feet[i].stance {
                    continue;
                }
                let target = frac(self.phase + self.offs[i]);
                let ft = self.feet[i];
                let ph = frac(ft.phase + f * dt + 4.0 * dt * wrap_half(target - ft.phase));
                let mut ft = ft;
                ft.phase = ph;
                let in_stance = ph < duty;
                if ft.stance && !in_stance {
                    ft.stance = false;
                    ft.lift = [ft.x, ft.z];
                }
                if !ft.stance && in_stance {
                    ft.stance = true;
                    ft.x = ft.land[0];
                    ft.z = ft.land[1];
                    ft.y = self.legs[i].toe;
                    touch |= 1 << i;
                }
                if !ft.stance {
                    let sw = clamp((ph - duty) / (1.0 - duty), 0.0, 1.0);
                    let tr = (1.0 - sw) * (1.0 - duty) / fz;
                    let px = body.x + vw[0] * tr;
                    let pz = body.z + vw[1] * tr;
                    let yaw = body.yaw + body.w * tr;
                    let l = &self.legs[i];
                    let mut land = to_world(
                        l.x + self.offsets[i][0],
                        l.z + self.offsets[i][1],
                        px,
                        pz,
                        yaw,
                    );
                    land[0] += vw[0] * duty / fz * 0.5;
                    land[1] += vw[1] * duty / fz * 0.5;
                    ft.land = land;
                    let e = ease(smooth, sw);
                    ft.x = lerp(ft.lift[0], land[0], e);
                    ft.z = lerp(ft.lift[1], land[1], e);
                    let k = if l.front { 1.15 } else { 1.0 };
                    ft.y = l.toe
                        + clr
                            * k
                            * libm::sin(core::f64::consts::PI * sw)
                            * (0.6 + 0.4 * clamp(v, 0.0, 1.5));
                    ft.swing = sw;
                }
                self.feet[i] = ft;
            }
            // a stance foot left far behind lifts at once
            for i in 0..n {
                if self.feet[i].stance {
                    let s = self.nominal(i, body.x, body.z, body.yaw);
                    if libm::hypot(s[0] - self.feet[i].x, s[1] - self.feet[i].z)
                        > self.params.relift
                    {
                        let ft = &mut self.feet[i];
                        ft.stance = false;
                        ft.phase = duty + 0.01;
                        ft.lift = [ft.x, ft.z];
                        ft.land = [ft.x, ft.z];
                    }
                }
            }
        } else {
            let swinging = self.feet.iter().any(|f| f.step.is_some());
            for i in 0..n {
                let s = self.nominal(i, body.x, body.z, body.yaw);
                let toe = self.legs[i].toe;
                let ft = &mut self.feet[i];
                if let Some((t, a)) = ft.step {
                    // a step time of zero, negative or not a number would never end the step
                    let st = self.params.step_time;
                    let t = t + dt / if st > 1e-3 { st } else { 1e-3 };
                    let u = clamp(t, 0.0, 1.0);
                    let e = ease(smooth, u);
                    ft.x = lerp(a[0], s[0], e);
                    ft.z = lerp(a[1], s[1], e);
                    ft.y = toe
                        + 0.05 * self.params.clearance_scale * libm::sin(core::f64::consts::PI * u);
                    ft.stance = false;
                    ft.step = Some((t, a));
                    if u >= 1.0 {
                        ft.step = None;
                        ft.stance = true;
                        touch |= 1 << i;
                    }
                } else if !swinging
                    && libm::hypot(ft.x - s[0], ft.z - s[1]) > self.params.step_threshold
                {
                    ft.step = Some((0.0, [ft.x, ft.z]));
                } else {
                    ft.stance = true;
                    ft.y = toe;
                }
            }
        }
        touch
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use organic::Mulberry32;

    pub(crate) fn dog() -> Gait {
        let legs = alloc::vec![
            LegSpec {
                x: 0.09,
                z: 0.22,
                toe: 0.02,
                front: true
            },
            LegSpec {
                x: -0.09,
                z: 0.22,
                toe: 0.02,
                front: true
            },
            LegSpec {
                x: 0.09,
                z: -0.2,
                toe: 0.02,
                front: false
            },
            LegSpec {
                x: -0.09,
                z: -0.2,
                toe: 0.02,
                front: false
            },
        ];
        Gait::quadruped(legs, 0.42)
    }

    #[test]
    fn stance_feet_do_not_slide_and_trot_pairs_hold() {
        let mut g = dog();
        let mut r = Mulberry32::new(4);
        let mut body = BodyMotion {
            v: 2.0,
            ..Default::default()
        };
        let dt = 1.0 / 120.0;
        g.reset(0.0, 0.0, 0.0);
        let mut prev = g.feet.clone();
        let mut slide: f64 = 0.0;
        let mut diag_match = 0;
        let mut frames = 0;
        for k in 0..1200 {
            body.z += body.v * dt;
            g.update(dt, body, &mut r);
            if k > 240 {
                for i in 0..4 {
                    if prev[i].stance && g.feet[i].stance {
                        slide = slide.max(libm::hypot(
                            g.feet[i].x - prev[i].x,
                            g.feet[i].z - prev[i].z,
                        ));
                    }
                }
                frames += 1;
                if g.feet[0].stance == g.feet[3].stance && g.feet[1].stance == g.feet[2].stance {
                    diag_match += 1;
                }
            }
            prev = g.feet.clone();
        }
        // 2 m/s on a 0.42 m leg is Fr 0.97: a trot
        assert!(g.weights[2] > 0.9, "{:?}", g.weights);
        assert!(slide < 1e-12, "stance foot slid {slide}");
        assert!(
            diag_match as f64 / frames as f64 > 0.9,
            "{diag_match} of {frames}"
        );
    }

    #[test]
    fn comes_to_rest_with_feet_under_the_body() {
        let mut g = dog();
        let mut r = Mulberry32::new(5);
        let dt = 1.0 / 60.0;
        let mut body = BodyMotion {
            v: 0.8,
            ..Default::default()
        };
        for _ in 0..300 {
            body.z += body.v * dt;
            g.update(dt, body, &mut r);
        }
        body.v = 0.0;
        for _ in 0..600 {
            g.update(dt, body, &mut r);
        }
        assert!(g.standing);
        for i in 0..4 {
            let s = g.nominal(i, body.x, body.z, body.yaw);
            assert!(
                libm::hypot(s[0] - g.feet[i].x, s[1] - g.feet[i].z)
                    <= g.params.step_threshold + 1e-9
            );
        }
    }

    #[test]
    fn feet_stay_near_the_body_while_turning() {
        let mut g = dog();
        let mut r = Mulberry32::new(6);
        let dt = 1.0 / 60.0;
        let mut body = BodyMotion {
            v: 1.2,
            w: 1.5,
            ..Default::default()
        };
        for _ in 0..900 {
            body.yaw += body.w * dt;
            body.x += libm::sin(body.yaw) * body.v * dt;
            body.z += libm::cos(body.yaw) * body.v * dt;
            g.update(dt, body, &mut r);
            for i in 0..4 {
                let s = g.nominal(i, body.x, body.z, body.yaw);
                assert!(
                    libm::hypot(s[0] - g.feet[i].x, s[1] - g.feet[i].z) < g.params.relift + 0.3
                );
            }
        }
    }

    #[test]
    fn no_foot_jumps_on_the_first_frames_of_a_stride() {
        // a stride started away from the origin used to land a foot that
        // wrapped in its first frame at a stale spot (0, 0)
        for &hz in &[30.0, 60.0, 120.0] {
            let dt = 1.0 / hz;
            let mut v = 0.2;
            while v < 5.0 {
                let mut g = dog();
                let mut r = Mulberry32::new(3);
                g.reset(5.0, 5.0, 0.0);
                let mut body = BodyMotion {
                    x: 5.0,
                    z: 5.0,
                    v,
                    ..Default::default()
                };
                for _ in 0..(hz as usize) {
                    let prev = g.feet.clone();
                    body.z += v * dt;
                    g.update(dt, body, &mut r);
                    // one stride length, v / f, bounds any foot's move in a frame
                    let stride = v / g.freq.max(0.5);
                    for i in 0..4 {
                        let d = libm::hypot(g.feet[i].x - prev[i].x, g.feet[i].z - prev[i].z);
                        assert!(d < stride, "{v} m/s at {hz} Hz: foot {i} moved {d} m");
                    }
                }
                v += 0.1;
            }
        }
    }

    #[test]
    fn fixed_weights_override_the_froude_choice() {
        let mut g = dog();
        let mut r = Mulberry32::new(3);
        g.reset(0.0, 0.0, 0.0);
        g.fixed_weights = Some(alloc::vec![0.0, 0.0, 1.0, 0.0, 0.0]);
        let body = BodyMotion {
            v: 0.5,
            ..Default::default()
        };
        g.update(1.0 / 60.0, body, &mut r);
        // a walking speed, trotted as the caller asked
        assert_eq!(g.weights, alloc::vec![0.0, 0.0, 1.0, 0.0, 0.0]);
        assert!((g.duty - 0.42).abs() < 1e-12);
        assert!((g.freq - (1.8 + 0.3 * 0.5)).abs() < 1e-12);
        g.fixed_weights = None;
        g.update(1.0 / 60.0, body, &mut r);
        assert!(g.weights[0] > 0.99, "{:?}", g.weights);
    }

    #[test]
    fn a_bad_mix_or_step_time_does_not_freeze_the_legs() {
        let dt = 1.0 / 60.0;
        for mix in [
            alloc::vec![],
            alloc::vec![0.0; 5],
            alloc::vec![f64::NAN, 0.0, 0.0, 0.0, 0.0],
            alloc::vec![-1.0, 0.0, 0.0],
        ] {
            let mut g = dog();
            let mut r = Mulberry32::new(8);
            g.reset(0.0, 0.0, 0.0);
            g.fixed_weights = Some(mix.clone());
            let mut body = BodyMotion {
                v: 0.6,
                ..Default::default()
            };
            let mut landed = 0;
            for _ in 0..120 {
                body.z += body.v * dt;
                landed |= g.update(dt, body, &mut r);
            }
            // the speed choice walks on and every foot lands
            assert!(g.weights[0] > 0.99, "{mix:?} {:?}", g.weights);
            assert_eq!(landed, 0b1111, "{mix:?}");
        }
        // an unscaled mix is scaled, bad entries dropped: half walk, half trot
        let mut g = dog();
        let mut r = Mulberry32::new(8);
        g.fixed_weights = Some(alloc::vec![2.0, f64::NAN, 2.0, -1.0, f64::INFINITY]);
        g.update(dt, BodyMotion::default(), &mut r);
        assert_eq!(g.weights, alloc::vec![0.5, 0.0, 0.5, 0.0, 0.0]);
        assert!((g.duty - (0.64 + 0.42) / 2.0).abs() < 1e-12);
        for st in [0.0, -1.0, f64::NAN] {
            let mut g = dog();
            g.params.step_time = st;
            g.reset(0.0, 0.0, 0.0);
            let body = BodyMotion {
                x: 0.1,
                ..Default::default()
            };
            g.update(dt, body, &mut r);
            g.update(0.0, body, &mut r);
            for _ in 0..10 {
                g.update(dt, body, &mut r);
            }
            for f in &g.feet {
                assert!(f.x.is_finite() && f.stance, "step time {st}: {f:?}");
            }
        }
    }

    #[test]
    fn froude_stays_current_under_a_fixed_mix() {
        let mut g = dog();
        let mut r = Mulberry32::new(9);
        g.fixed_weights = Some(alloc::vec![1.0]);
        g.update(
            1.0 / 60.0,
            BodyMotion {
                v: 2.0,
                ..Default::default()
            },
            &mut r,
        );
        assert!(g.froude.froude() > 0.5, "{}", g.froude.froude());
    }

    #[test]
    fn smoothstep_eases_a_standing_step() {
        let run = |smooth: bool| {
            let mut g = dog();
            g.params.smoothstep = smooth;
            let mut r = Mulberry32::new(5);
            g.reset(0.0, 0.0, 0.0);
            // the body slides 0.1 m left: each foot steps back under it in turn
            let body = BodyMotion {
                x: 0.1,
                ..Default::default()
            };
            let dt = g.params.step_time / 4.0;
            g.update(dt, body, &mut r);
            g.update(dt, body, &mut r);
            g.feet[0].x
        };
        // from 0.09 to 0.19 m, a quarter through the step: smoothstep 0.15625 of
        // the way, minimum jerk 0.103515625
        assert!((run(true) - 0.105625).abs() < 1e-12, "{}", run(true));
        assert!((run(false) - 0.1003515625).abs() < 1e-12, "{}", run(false));
    }

    #[test]
    fn placed_feet_stand_where_they_were_left() {
        let mut g = dog();
        let mut r = Mulberry32::new(6);
        g.reset(0.0, 0.0, 0.0);
        g.update(
            0.1,
            BodyMotion {
                v: 1.0,
                ..Default::default()
            },
            &mut r,
        );
        assert!(!g.standing);
        let spots = [[0.1, 0.23], [-0.08, 0.21], [0.09, -0.19], [-0.1, -0.2]];
        g.place(&spots);
        assert!(g.standing);
        g.update(1.0 / 60.0, BodyMotion::default(), &mut r);
        for i in 0..4 {
            let f = g.feet[i];
            assert!(
                f.stance && f.x == spots[i][0] && f.z == spots[i][1],
                "{i} {f:?}"
            );
            assert!((f.y - g.legs[i].toe).abs() < 1e-12);
        }
    }

    #[test]
    fn sitting_does_not_slide_planted_feet() {
        let mut g = dog();
        let mut r = Mulberry32::new(7);
        let dt = 1.0 / 60.0;
        g.reset(0.0, 0.0, 0.0);
        g.offsets = alloc::vec![[0.0, 0.05], [0.0, 0.05], [0.0, 0.13], [0.0, 0.13]];
        let body = BodyMotion {
            posed: 1.0,
            ..Default::default()
        };
        for _ in 0..60 {
            let prev = g.feet.clone();
            g.update(dt, body, &mut r);
            for i in 0..4 {
                if prev[i].stance && g.feet[i].stance {
                    let d = libm::hypot(g.feet[i].x - prev[i].x, g.feet[i].z - prev[i].z);
                    assert!(d < 1e-12, "planted foot {i} slid {d} m");
                }
            }
        }
    }

    #[test]
    fn no_stance_foot_in_the_air() {
        let dt = 1.0 / 60.0;
        for seed in 0..40 {
            let mut g = dog();
            let mut r = Mulberry32::new(seed);
            g.reset(0.0, 0.0, 0.0);
            // drift the body so a standing step starts, then command a walk
            let mut body = BodyMotion {
                x: 0.1 + 0.002 * seed as f64,
                ..Default::default()
            };
            for k in 0..120 {
                if k == 3 + (seed as usize % 10) {
                    body.v = 0.8;
                }
                body.z += body.v * dt;
                g.update(dt, body, &mut r);
                for i in 0..4 {
                    if g.feet[i].stance {
                        let h = g.feet[i].y - g.legs[i].toe;
                        assert!(
                            h.abs() < 1e-9,
                            "seed {seed} frame {k}: stance foot {i} at {h} m"
                        );
                    }
                }
            }
        }
    }
}
