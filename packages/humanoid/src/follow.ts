// Which robot body turns which humanoid bone, for a body that follows the
// robot (BodyFollow in ./three). Plain data, so another robot brings its own.

/** Robot bodies to humanoid bones (VRM 1.0 names), and the segments posed to the robot's zero pose first. */
export interface FollowMap {
  /** Humanoid bone to the robot body whose rotation it copies, parents before children. */
  bones: Record<string, string>;
  /** The bone that travels with the robot; it must be in `bones`. */
  root: string;
  /**
   * Bones turned once, before following, so the segment from `bone` to `child` points as the
   * robot's segment from body `from` to body `to` does at qpos0: a T pose's arms come down
   * to a robot's arms at its sides. Parents before children.
   */
  segments: { bone: string; child: string; from: string; to: string }[];
  /**
   * For reading a pose (PoseToRobot): a bone whose robot body should take its rotation from a
   * bone further out, the first of the list the body has. A torso hangs from the top of the spine.
   */
  read?: Record<string, string[]>;
}

const side = (s: "left" | "right") => {
  const S = s === "left" ? "left" : "right";
  return {
    bones: {
      [`${s}UpperLeg`]: `${S}_hip_yaw_link`,
      [`${s}LowerLeg`]: `${S}_knee_link`,
      [`${s}Foot`]: `${S}_ankle_roll_link`,
      [`${s}UpperArm`]: `${S}_shoulder_yaw_link`,
      [`${s}LowerArm`]: `${S}_elbow_link`,
      [`${s}Hand`]: `${S}_wrist_yaw_link`,
    },
    segments: [
      { bone: `${s}UpperLeg`, child: `${s}LowerLeg`, from: `${S}_hip_roll_link`, to: `${S}_knee_link` },
      { bone: `${s}LowerLeg`, child: `${s}Foot`, from: `${S}_knee_link`, to: `${S}_ankle_pitch_link` },
      { bone: `${s}UpperArm`, child: `${s}LowerArm`, from: `${S}_shoulder_roll_link`, to: `${S}_elbow_link` },
      { bone: `${s}LowerArm`, child: `${s}Hand`, from: `${S}_elbow_link`, to: `${S}_wrist_roll_link` },
    ],
  };
};
const L = side("left"), R = side("right");

/**
 * The Unitree G1, both models (MuJoCo Menagerie's and the gear-sonic deploy model share
 * these body names). At its zero pose the legs hang straight, the arms hang at the sides and
 * the forearms point forward, elbows at a right angle (measured).
 */
export const G1_FOLLOW: FollowMap = {
  bones: { hips: "pelvis", spine: "torso_link", ...L.bones, ...R.bones },
  root: "hips",
  segments: [...L.segments, ...R.segments],
  read: { spine: ["upperChest", "chest", "spine"] },
};
