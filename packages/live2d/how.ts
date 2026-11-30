// how this works: the fold of the package page and of the suite tool. Plain data, no imports;
// shape in tools/how.d.ts, checked by tsconfig.how.json, shipped in the tarball, never imported
// by the runtime entry. Text from the README.
const how: HowDoc = {
  what: "live2d cubism models in a canvas: open a zip, folder or url, then motions, expressions, blink, breath, look and lip sync, drawn by a webgl renderer written here.",
  how: [
    "the files are read from a zip, a dropped folder or a url: the .model3.json names the .moc3, the textures, motions and expressions; files it names that are not there are listed, and the model still opens.",
    "live2d's own cubism core reads the .moc3. it is never bundled: the first open adds it to the page from cubism.live2d.com, under live2d's licence, which the page is told.",
    "each frame starts from the parameters' defaults, then motions (crossfaded), the expression, the blink, breath, where it looks and the mouth level, then physics swings the hair and cloth from the head and body; the renderer draws the meshes in order with their blend modes and clipping masks.",
  ],
  packages: ["@hackbuild/live2d"],
  install: "npm install @hackbuild/live2d",
  today: "git clone https://github.com/hackbuild/hackbuild-motion && cd hackbuild-motion && npm ci && npm run build && npm pack -w @hackbuild/live2d",
  code: `import { createLive2D, filesFrom, modelFromFiles } from "@hackbuild/live2d";

const source = await modelFromFiles(await filesFrom(input.files));
const model = await createLive2D(canvas, source, { frame: "bust" });
model.expression("smile");
model.look(0.3, 0.1);
model.mouth(level); // 0 to 1, each frame, from a lip sync level`,
  lang: "ts",
  links: { page: "https://hackbuild.github.io/hackbuild-motion/live2d/", source: "https://github.com/hackbuild/hackbuild-motion/tree/main/packages/live2d" },
};

export default how;
