import { createLive2D, filesFrom, modelFromFiles } from "@hackbuild/live2d";

const canvas = document.querySelector<HTMLCanvasElement>("canvas")!;
const input = document.querySelector<HTMLInputElement>("input[type=file]")!;

// a .zip of a cubism 3 or later model, or its folder (input webkitdirectory)
input.addEventListener("change", async () => {
  const source = await modelFromFiles(await filesFrom(input.files ?? []));
  const model = await createLive2D(canvas, source, { frame: "bust", onLicence: (line) => console.info(line) });
  model.expression(model.expressions[0] ?? null);
  model.look(0.3, 0.1);
  let t = 0;
  setInterval(() => model.mouth(0.5 + 0.5 * Math.sin((t += 0.4))), 60);
});
