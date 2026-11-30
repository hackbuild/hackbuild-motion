import { CUBISM_CORE_LICENCE, createLive2D, filesFrom, modelFromFiles, modelFromUrl, type Live2DModel } from "@hackbuild/live2d";
import { $, attr, auto, check, finish, onDrop, params, readout, result, status } from "../shared/ui.js";

const r = result("live2d");
$("#controls").innerHTML = `
<div class="hb-dropzone" id="drop"><span>drop a live2d model here: a .zip, or its folder of files (cubism 3 and later, .moc3), or tap to pick</span> <input id="file" type="file" multiple aria-label="pick a live2d model zip or its files"></div>
<label class="hb-ctl is-wide">or a .model3.json url <input class="hb-input" id="url" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="${attr(params.get("url") ?? "")}"></label>
<button class="hb-btn" id="go">open the url</button>
<label class="hb-ctl">expression <select class="hb-select" id="exp" disabled></select></label>
<label class="hb-ctl">motion <select class="hb-select" id="mot" disabled></select></label>
<label class="hb-ctl">frame <select class="hb-select" id="frame"><option value="full">full body</option><option value="bust">head and shoulders</option></select></label>
<label class="hb-ctl">mouth <input id="mouth" type="range" min="0" max="1" step="0.01" value="0"></label>`;
const note = document.createElement("p");
note.className = "pg-note";
note.textContent = `no model ships with this page: live2d sample models carry live2d's own licence. ${CUBISM_CORE_LICENCE} your model stays in this tab.`;
$("#controls").prepend(note);
const canvas = document.createElement("canvas");
canvas.style.cssText = "width:100%;height:100%;display:block";
$("#stage").append(canvas);
const exp = $("#exp") as HTMLSelectElement;
const mot = $("#mot") as HTMLSelectElement;
let model: Live2DModel | null = null;

async function open(get: () => ReturnType<typeof modelFromUrl>) {
  model?.dispose();
  model = null;
  try {
    status("reading the model.");
    const src = await get();
    status(`opening ${src.name}; the cubism core loads from cubism.live2d.com the first time.`);
    const t0 = performance.now();
    model = await createLive2D(canvas, src, { frame: ($("#frame") as HTMLSelectElement).value as "full" });
    const ms = Math.round(performance.now() - t0);
    exp.innerHTML = `<option value="">none</option>${model.expressions.map((e) => `<option>${attr(e)}</option>`).join("")}`;
    mot.innerHTML = Object.entries(model.motions).flatMap(([g, n]) => Array.from({ length: n }, (_, i) => `<option value="${attr(g)}|${i}">${attr(g)} ${i + 1}</option>`)).join("");
    exp.disabled = !model.expressions.length;
    mot.disabled = !Object.keys(model.motions).length;
    readout({ model: model.name, core: model.coreVersion, parameters: String(model.parameters.length), expressions: String(model.expressions.length), "motion groups": String(Object.keys(model.motions).length), "open ms (measured)": String(ms), missing: String(model.missing.length) });
    status(model.missing.length ? `${model.name} is open. ${model.missing.length} files it names are missing: ${model.missing.slice(0, 3).join(", ")}.` : `${model.name} is open. move the pointer over it to turn its head.`, model.missing.length ? "warn" : "ok");
    check(r, "opened", "pass");
    finish(r, "pass");
  } catch (e) {
    status(e instanceof Error ? e.message : String(e), "bad");
    check(r, "opened", "fail", String(e));
    finish(r, "fail", String(e));
  }
}

onDrop($("#drop"), (files) => void open(async () => modelFromFiles(await filesFrom(files))), $("#file") as HTMLInputElement);
$("#go").addEventListener("click", () => { const u = ($("#url") as HTMLInputElement).value.trim(); if (u) void open(() => modelFromUrl(u)); });
exp.addEventListener("change", () => model?.expression(exp.value || null));
mot.addEventListener("change", () => { const [g, i] = mot.value.split("|"); model?.motion(g!, Number(i)); });
($("#frame") as HTMLSelectElement).addEventListener("change", (e) => model?.frame((e.target as HTMLSelectElement).value as "full"));
($("#mouth") as HTMLInputElement).addEventListener("input", (e) => model?.mouth(Number((e.target as HTMLInputElement).value)));
canvas.addEventListener("pointermove", (e) => { const b = canvas.getBoundingClientRect(); model?.look(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2); });
addEventListener("resize", () => model?.resize());
if (params.get("url")) void open(() => modelFromUrl(params.get("url")!));
else {
  status("drop a live2d model to start. nothing loads until you do.");
  if (auto) { check(r, "opened", "not run", "no model ships with the page"); finish(r, "not run", "no model ships with the page"); }
}
