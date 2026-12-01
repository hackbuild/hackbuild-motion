/**
 * The Unitree G1 (29 joints) from MuJoCo Menagerie, pinned to one commit:
 * its scene, model and 35 meshes load at run time from GitHub and are not
 * part of this library. The model holds its pose with position actuators;
 * its keyframe "stand" is the robot upright with its arms down.
 */

/** The G1 from MuJoCo Menagerie, by URL, with its licence and download size. */
export const G1 = {
  name: "unitree g1, 29 joints",
  /** The scene (floor and light) that includes the robot, at menagerie commit 98a70c5. */
  url: "https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/98a70c569c4c1b6da467a20012f766ee1f8dc521/unitree_g1/scene.xml",
  licence: "unitree g1 model and meshes from mujoco menagerie, bsd-3-clause, copyright unitree robotics. they load at run time and are not part of this library.",
  /** The meshes the model uses, in bytes (vendor: GitHub's sizes). */
  bytes: 19_666_440,
  keyframe: "stand",
  /** The 29 actuated joints in the model's order: legs, waist, arms. */
  joints: [
    "left_hip_pitch_joint", "left_hip_roll_joint", "left_hip_yaw_joint", "left_knee_joint", "left_ankle_pitch_joint", "left_ankle_roll_joint",
    "right_hip_pitch_joint", "right_hip_roll_joint", "right_hip_yaw_joint", "right_knee_joint", "right_ankle_pitch_joint", "right_ankle_roll_joint",
    "waist_yaw_joint", "waist_roll_joint", "waist_pitch_joint",
    "left_shoulder_pitch_joint", "left_shoulder_roll_joint", "left_shoulder_yaw_joint", "left_elbow_joint", "left_wrist_roll_joint", "left_wrist_pitch_joint", "left_wrist_yaw_joint",
    "right_shoulder_pitch_joint", "right_shoulder_roll_joint", "right_shoulder_yaw_joint", "right_elbow_joint", "right_wrist_roll_joint", "right_wrist_pitch_joint", "right_wrist_yaw_joint",
  ],
} as const;
