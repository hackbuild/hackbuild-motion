//! Some files keep a rest pose that is not a T pose and put the T pose in
//! the first frame instead (the cgspeed BVH release of the CMU database
//! rests with the legs splayed about 20 degrees). When the first frame is
//! clearly closer to a T pose than the rest, it becomes the rest and is cut
//! from the clip.
//!
//! Others rest in no pose a body stands in: the Bandai Namco Research
//! motion sets rest with every bone along its joint's local +X, a straight
//! line, and the standing pose lives in the rotations. A retarget measures
//! each bone's direction and twist from the rest, so such a rest is
//! replaced by a T pose built from the clip's most upright frame.

use crate::retarget::child_of;
use crate::skeleton::{Clip, Skeleton};
use alloc::vec::Vec;
use organic::{Quat, Vec3};
use rig::bones::ALL;
use rig::bones::HumanBone::{self, *};
use rig::map_rig;
use rig::reference::reference_position;

const LIMBS: [(HumanBone, HumanBone, bool); 4] = [
    (LeftUpperArm, LeftLowerArm, true),
    (RightUpperArm, RightLowerArm, true),
    (LeftUpperLeg, LeftLowerLeg, false),
    (RightUpperLeg, RightLowerLeg, false),
];

/// Radians away from a T pose summed over the limbs (arms level, legs down),
/// in the body's own frame.
fn t_pose_error(p: &[Vec3], node: &dyn Fn(HumanBone) -> Option<usize>) -> Option<f64> {
    let up = (p[node(Head)?] - p[node(Hips)?]).normalize();
    let mut err = 0.0;
    for (a, b, arm) in LIMBS {
        let d = (p[node(b)?] - p[node(a)?]).normalize();
        let y = d.dot(up).clamp(-1.0, 1.0);
        err += if arm {
            libm::fabs(libm::asin(y))
        } else {
            libm::acos(-y)
        };
    }
    Some(err)
}

/// The skeleton and clip with the first frame as the rest, when that frame
/// is the better T pose; `None` otherwise.
pub fn rest_from_first_frame(skel: &Skeleton, clip: &Clip) -> Option<(Skeleton, Clip)> {
    if clip.frames() < 2 {
        return None;
    }
    let map = map_rig(&skel.nodes());
    let node = |b: HumanBone| map.node(b);
    let (_, rest_p) = skel.rest_world();
    let (_, first_p) = skel.pose(clip, 0);
    let rest_err = t_pose_error(&rest_p, &node)?;
    let first_err = t_pose_error(&first_p, &node)?;
    if !(first_err < 0.5 && first_err < rest_err - 0.2) {
        return None;
    }
    let mut s = skel.clone();
    s.rest_r = clip.rotations[0].clone();
    for j in 0..s.len() {
        if clip.moves.get(j) == Some(&true) {
            s.rest_t[j] = clip.translations[0][j];
        }
    }
    let t0 = clip.times[1];
    let c = Clip {
        times: clip.times[1..].iter().map(|t| t - t0).collect::<Vec<_>>(),
        rotations: clip.rotations[1..].to_vec(),
        translations: clip.translations[1..].to_vec(),
        moves: clip.moves.clone(),
    };
    Some((s, c))
}

/// A leg this far from straight down, in radians, is no pose a body stands
/// in (60 degrees).
const STANDS: f64 = core::f64::consts::FRAC_PI_3;

/// Radians each leg leans away from straight down (`-up`), the larger of
/// the two; `None` without legs.
fn leg_lean(p: &[Vec3], up: Vec3, node: &dyn Fn(HumanBone) -> Option<usize>) -> Option<f64> {
    let mut worst: f64 = 0.0;
    for (a, b) in [(LeftUpperLeg, LeftLowerLeg), (RightUpperLeg, RightLowerLeg)] {
        let d = (p[node(b)?] - p[node(a)?]).normalize();
        worst = worst.max(libm::acos((-d.dot(up)).clamp(-1.0, 1.0)));
    }
    Some(worst)
}

/// The body's own up in a pose: head (or neck) over hips.
fn body_up(p: &[Vec3], node: &dyn Fn(HumanBone) -> Option<usize>) -> Option<Vec3> {
    Some((p[node(Head).or(node(Neck))?] - p[node(Hips)?]).normalize())
}

/// Radians the upper arms lean out of the body's side plane (up and left),
/// the larger of the two; 0 without arms. An arm in that plane turns to the
/// T pose about the forward axis, which keeps its twist natural.
fn arm_lean(p: &[Vec3], up: Vec3, node: &dyn Fn(HumanBone) -> Option<usize>) -> f64 {
    let (Some(la), Some(ra)) = (node(LeftUpperArm), node(RightUpperArm)) else {
        return 0.0;
    };
    let fwd = (p[la] - p[ra]).reject(up).normalize().cross(up).normalize();
    let mut worst: f64 = 0.0;
    for (a, b) in [(LeftUpperArm, LeftLowerArm), (RightUpperArm, RightLowerArm)] {
        let (Some(i), Some(j)) = (node(a), node(b)) else {
            continue;
        };
        let d = (p[j] - p[i]).normalize();
        worst = worst.max(libm::asin(d.dot(fwd).abs().min(1.0)));
    }
    worst
}

/// The file's world up: of its six axis directions, the one nearest the
/// body's up averaged over the clip (a lean held through a clip stays a
/// lean, and a clip that lies down part of the time still stands on it).
fn world_up(
    skel: &Skeleton,
    clip: &Clip,
    node: &dyn Fn(HumanBone) -> Option<usize>,
) -> Option<Vec3> {
    let mut sum = Vec3::ZERO;
    for f in 0..clip.frames() {
        let (_, p) = skel.pose(clip, f);
        sum += body_up(&p, node)?;
    }
    let axes = [Vec3::X, Vec3::Y, Vec3::Z, -Vec3::X, -Vec3::Y, -Vec3::Z];
    let best = axes
        .iter()
        .copied()
        .fold(Vec3::Y, |a, b| if b.dot(sum) > a.dot(sum) { b } else { a });
    (best.dot(sum) > 0.0).then_some(best)
}

/// The next mapped humanoid bone along `b`'s chain (a missing upper chest
/// or finger joint skipped), with its joint.
fn next_mapped(
    b: HumanBone,
    node: &dyn Fn(HumanBone) -> Option<usize>,
) -> Option<(HumanBone, usize)> {
    let mut c = child_of(b)?;
    for _ in 0..3 {
        if let Some(k) = node(c) {
            return Some((c, k));
        }
        c = child_of(c)?;
    }
    None
}

/// True when joint `i` lies below joint `j` (parents come first).
fn descends(skel: &Skeleton, i: usize, j: usize) -> bool {
    let mut a = skel.parents[i];
    while let Some(x) = a {
        if x == j {
            return true;
        }
        if x < j {
            return false;
        }
        a = skel.parents[x];
    }
    false
}

/// When the rest is no pose a body stands in (a leg more than 60 degrees off
/// straight down): the skeleton with a T pose built from the clip as its
/// rest; the clip is kept whole. `None` otherwise, or when no frame stands.
///
/// Up is the file's world axis nearest the body's up over the clip. The
/// frame used is the one standing straightest on it: torso upright, legs
/// hanging, upper arms nearest the side plane. Parents first, each mapped
/// bone turns the shortest way from where it points onto its reference T
/// pose direction in that frame's body (up, and left from the shoulders),
/// so each limb keeps the twist the motion gives it: arms hanging at the
/// sides come up palms down. Rest translations stay the file's.
pub fn rest_from_pose(skel: &Skeleton, clip: &Clip) -> Option<Skeleton> {
    let map = map_rig(&skel.nodes());
    let node = |b: HumanBone| map.node(b);
    let (_, rest_p) = skel.rest_world();
    if leg_lean(&rest_p, body_up(&rest_p, &node)?, &node)? <= STANDS {
        return None;
    }
    let up = world_up(skel, clip, &node)?;
    // the frame most like standing on the file's floor: torso upright, legs
    // hanging straightest, upper arms nearest the side plane
    let mut best: Option<(f64, usize)> = None;
    for f in 0..clip.frames() {
        let (_, p) = skel.pose(clip, f);
        let Some(legs) = leg_lean(&p, up, &node) else {
            continue;
        };
        let torso = libm::acos(body_up(&p, &node)?.dot(up).clamp(-1.0, 1.0));
        let score = torso + legs + arm_lean(&p, up, &node);
        if best.is_none_or(|(s, _)| score < s) {
            best = Some((score, f));
        }
    }
    let (_, f) = best?;
    // the frame's rotations on the file's own rest translations, so the
    // hips keep the file's rest height and the clip its own path
    let (mut wr, mut wp) = skel.forward(&clip.rotations[f], &skel.rest_t);
    if leg_lean(&wp, up, &node)? > STANDS {
        return None;
    }
    let left = node(LeftUpperArm).or(node(LeftShoulder))?;
    let right = node(RightUpperArm).or(node(RightShoulder))?;
    let side = (wp[left] - wp[right]).reject(up).normalize();
    if side.length() < 0.5 {
        return None;
    }
    let fwd = side.cross(up).normalize();
    let world = |r: Vec3| side * r.x + up * r.y + fwd * r.z;
    let mut bone_of: Vec<Option<HumanBone>> = alloc::vec![None; skel.len()];
    for b in ALL {
        if let Some(j) = node(*b) {
            bone_of[j] = Some(*b);
        }
    }
    for j in 0..skel.len() {
        let Some(b) = bone_of[j] else { continue };
        let Some((c, k)) = next_mapped(b, &node) else {
            continue;
        };
        let d = wp[k] - wp[j];
        let t = world(reference_position(c) - reference_position(b)).normalize();
        if d.length() < 1e-9 || t.length() < 0.5 {
            continue;
        }
        let turn = Quat::from_unit_vectors(d.normalize(), t);
        let pivot = wp[j];
        for i in j..skel.len() {
            if i == j || descends(skel, i, j) {
                wr[i] = turn.mul(wr[i]).normalize();
                wp[i] = pivot + turn.rotate(wp[i] - pivot);
            }
        }
    }
    let mut s = skel.clone();
    for j in 0..s.len() {
        s.rest_r[j] = match s.parents[j] {
            Some(p) => wr[p].inverse().mul(wr[j]).normalize(),
            None => wr[j],
        };
    }
    Some(s)
}
