export type CompanionId =
  | "companion:3d_party"
  | "companion:3d_party2"
  | "companion:balloons"
  | "companion:coins"
  | "companion:hearts"
  | "companion:nova_bunny_coin"
  | "companion:read"
  | "companion:sleepy_moon"
  | "companion:star_blow"
  | "companion:star_explode"
  | "companion:star_throw"
  | "companion:study"
  | "companion:study_2";

export const COMPANION_ASSETS: Record<CompanionId, any> = {
  "companion:3d_party": require("./stage/3d_party.png"),
  "companion:3d_party2": require("./stage/3d_party2.png"),
  "companion:balloons": require("./stage/balloons.png"),
  "companion:coins": require("./stage/coins.png"),
  "companion:hearts": require("./stage/hearts.png"),
  "companion:nova_bunny_coin": require("./stage/nova_bunny_coin.png"),
  "companion:read": require("./stage/read.png"),
  "companion:sleepy_moon": require("./stage/sleepy_moon.png"),
  "companion:star_blow": require("./stage/star_blow.png"),
  "companion:star_explode": require("./stage/star_explode.png"),
  "companion:star_throw": require("./stage/star_throw.png"),
  "companion:study": require("./stage/study.png"),
  "companion:study_2": require("./stage/study_2.png"),
};
