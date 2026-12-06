"use strict";

/* 表格导入：读取 .xlsx / .csv，识别食物名称与营养列，预览后加入食物库。 */

const importFields = {
  name: {label:"食物名称", syns:["食物名称","食品名称","食物","食品","品名","菜品名称","菜品","菜名","名称","商品名","food name","food","name","dish","item"]},
  energy: {label:"热量/能量", syns:["热量","能量","千卡","大卡","kcal","千焦","kj","calorie","calories","energy"]},
  carb: {label:"碳水化合物", syns:["碳水化合物","碳水","糖类","carbs","carbohydrate","carb"]},
  protein: {label:"蛋白质", syns:["蛋白质","蛋白","protein"]},
  fat: {label:"脂肪", syns:["脂肪","fat","lipid"]},
  grams: {label:"每份克数", syns:["每份克数","克数","克重","净含量","每份重量","重量","serving weight","grams","gram","weight"]},
  unit: {label:"单位", syns:["单位","份量单位","规格","unit"]},
  price: {label:"价格（元）", syns:["价格","单价","售价","餐费","金额","费用","price","cost","元"]},
  category: {label:"类别", syns:["类别","分类","种类","类型","category","type"]}
};
const normText = value => String(value ?? "").toLowerCase().replace(/[\s_\-—–·,，.。:：;；()（）\[\]【】\/\\|+"'“”‘’]/g, "");
const normName = value => normText(value);
const cellAt = (row, index) => index == null ? null : row?.[index] ?? null;
const colName = index => {
  let name = "", n = index + 1;
  while (n > 0) { const m = (n - 1) % 26; name = String.fromCharCode(65 + m) + name; n = Math.floor((n - 1) / 26); }
  return name;
};
const shown = value => value == null ? "—" : (round(value, 1)).toLocaleString("zh-CN");
const scale = (value, factor) => value == null ? null : round(value * factor, 1);

function sheetNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (value == null) return null;
  const text = String(value).replace(/[,\s，]/g, "").replace(/[−–]/g, "-");
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function headerScore(cell, syns) {
  const header = normText(cell);
  if (!header) return 0;
  let best = 0;
  for (const syn of syns) {
    const s = normText(syn);
    if (!s) continue;
    if (header === s) best = Math.max(best, 4);
    else if (/[\u4e00-\u9fff]/.test(s)) { if (header.includes(s)) best = Math.max(best, 2); }
    else if (header.startsWith(s) || (s.length >= 4 && header.includes(s))) best = Math.max(best, 2);
  }
  return best;
}
function energyUnitOf(cell) {
  const header = normText(cell);
  if (/千焦|kj/.test(header.replace(/kcal/g, ""))) return "kj";
  return "kcal";
}

function tidyGrid(grid) {
  let width = 0, last = -1;
  grid.forEach((line, i) => {
    if (line && line.some(v => v != null && String(v).trim() !== "")) { last = i; width = Math.max(width, line.length); }
  });
  if (last < 0) return [];
  return grid.slice(0, last + 1).map(line => Array.from({length:width}, (_, i) => line?.[i] ?? ""));
}

/* ---------- xlsx（ZIP + XML，无外部依赖） ---------- */
function findEOCD(view) {
  const start = Math.max(0, view.byteLength - 65557);
  for (let i = view.byteLength - 22; i >= start; i--) if (view.getUint32(i, true) === 0x06054b50) return i;
  return -1;
}
function openZip(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  const eocd = findEOCD(view);
  if (eocd < 0) throw new Error("不是有效的 xlsx 文件");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (count === 0xFFFF || offset === 0xFFFFFFFF) throw new Error("暂不支持 ZIP64 格式的大表格，请另存为普通 xlsx 或 csv");
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder("utf-8").decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    entries.set(name, {method, compSize, localOffset});
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return {view, bytes, entries};
}
async function readZipEntry(zip, name) {
  const info = zip.entries.get(name);
  if (!info) return null;
  const offset = info.localOffset, view = zip.view;
  if (view.getUint32(offset, true) !== 0x04034b50) throw new Error("xlsx 压缩包结构异常");
  const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  const data = zip.bytes.slice(start, start + info.compSize);
  let raw;
  if (info.method === 0) raw = data;
  else if (info.method === 8) {
    if (typeof DecompressionStream !== "function") throw new Error("当前浏览器不支持解压 xlsx，请升级浏览器或改用 csv");
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    raw = new Uint8Array(await new Response(stream).arrayBuffer());
  } else throw new Error("暂不支持这种 xlsx 压缩方式，请另存为 csv");
  return new TextDecoder("utf-8").decode(raw);
}
function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("xlsx 内容无法解析");
  return doc;
}
function readSharedStrings(xml) {
  if (!xml) return [];
  const doc = parseXml(xml);
  return [...doc.getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent || "").join(""));
}
function cellColumn(ref) {
  const letters = String(ref ?? "").match(/^[A-Za-z]+/)?.[0];
  if (!letters) return null;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function sheetGrid(xml, shared) {
  const doc = parseXml(xml), grid = [];
  let next = 0;
  for (const row of doc.getElementsByTagName("row")) {
    const r = Number(row.getAttribute("r"));
    const index = Number.isInteger(r) && r > 0 ? r - 1 : next;
    const line = grid[index] || (grid[index] = []);
    let col = 0;
    for (const cell of row.getElementsByTagName("c")) {
      const idx = cellColumn(cell.getAttribute("r")) ?? col;
      const type = cell.getAttribute("t");
      let value = null;
      if (type === "inlineStr") {
        value = [...cell.getElementsByTagName("t")].map(t => t.textContent || "").join("");
      } else {
        const raw = cell.getElementsByTagName("v")[0]?.textContent ?? "";
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "str") value = raw;
        else if (type === "b") value = raw === "1" ? 1 : 0;
        else if (type === "e") value = "";
        else if (raw !== "") { const n = Number(raw); value = Number.isFinite(n) ? n : raw; }
      }
      if (value != null) line[idx] = value;
      col = idx + 1;
    }
    next = index + 1;
  }
  return tidyGrid(grid);
}
async function readXlsx(buffer) {
  const zip = openZip(buffer);
  const shared = readSharedStrings(await readZipEntry(zip, "xl/sharedStrings.xml"));
  const sheets = [];
  const workbook = await readZipEntry(zip, "xl/workbook.xml");
  const rels = await readZipEntry(zip, "xl/_rels/workbook.xml.rels");
  if (workbook && rels) {
    const relTargets = new Map([...parseXml(rels).getElementsByTagName("Relationship")]
      .map(rel => [rel.getAttribute("Id"), rel.getAttribute("Target")]));
    for (const sheet of parseXml(workbook).getElementsByTagName("sheet")) {
      const rid = sheet.getAttribute("r:id");
      let target = relTargets.get(rid) || "";
      if (!target) continue;
      let path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
      path = path.replace(/^xl\/xl\//, "xl/").replace(/\/\.\//g, "/");
      const xml = await readZipEntry(zip, path);
      if (xml) sheets.push({name:sheet.getAttribute("name") || "工作表" + (sheets.length + 1), grid:sheetGrid(xml, shared)});
    }
  }
  if (!sheets.length) {
    const fallback = [...zip.entries.keys()].filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
    if (!fallback) throw new Error("xlsx 里没有找到工作表");
    sheets.push({name:"Sheet1", grid:sheetGrid(await readZipEntry(zip, fallback), shared)});
  }
  return sheets;
}

/* ---------- csv ---------- */
function countOutsideQuotes(line, delim) {
  let count = 0, quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === delim && !quoted) count++;
  }
  return count;
}
function parseCsv(text) {
  const sample = text.split(/\r?\n/).find(line => line.trim()) || "";
  const candidates = [",", ";", "\t"].map(delim => ({delim, count:countOutsideQuotes(sample, delim)})).sort((a, b) => b.count - a.count);
  const delim = candidates[0].count ? candidates[0].delim : ",";
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return tidyGrid(rows);
}
function readCsv(buffer) {
  let text;
  try { text = new TextDecoder("utf-8", {fatal:true}).decode(buffer); }
  catch {
    try { text = new TextDecoder("gbk").decode(buffer); }
    catch { text = new TextDecoder("utf-8").decode(buffer); }
  }
  return [{name:"CSV", grid:parseCsv(text.replace(/^\uFEFF/, ""))}];
}
async function parseSheetFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) throw new Error("旧版 .xls 暂不支持，请在 Excel 中另存为 .xlsx 或 .csv");
  const buffer = await file.arrayBuffer();
  if (name.endsWith(".xlsx") || name.endsWith(".xlsm")) return readXlsx(buffer);
  if (name.endsWith(".csv") || name.endsWith(".txt")) return readCsv(buffer);
  throw new Error("请选择 .xlsx、.xlsm 或 .csv 文件");
}

/* ---------- 识别与预览 ---------- */
let sheetImport = null;

function detectHeader(sheet) {
  const grid = sheet.grid, fields = Object.keys(importFields);
  let best = {row:-1, score:0, found:null};
  for (let r = 0; r < Math.min(8, grid.length); r++) {
    const row = grid[r] || [];
    if (!row.some(v => String(v ?? "").trim())) continue;
    const found = {};
    let score = 0;
    for (const field of fields) {
      let bestCol = -1, bestScore = 0, bestUnit = "kcal";
      row.forEach((cell, c) => {
        const s = headerScore(cell, importFields[field].syns);
        if (!s) return;
        if (field === "energy") {
          const unit = energyUnitOf(cell);
          if (s > bestScore || (s === bestScore && unit === "kcal" && bestUnit !== "kcal")) { bestCol = c; bestScore = s; bestUnit = unit; }
        } else if (s > bestScore) { bestCol = c; bestScore = s; }
      });
      if (bestCol >= 0) { found[field] = {col:bestCol, score:bestScore, unit:bestUnit}; score += field === "name" ? bestScore * 2 : bestScore; }
    }
    if (best.found && score < best.score) continue;
    if (score > best.score) best = {row:r, score, found};
  }
  const map = Object.fromEntries(fields.map(f => [f, null]));
  let energyUnit = "kcal", per100 = false;
  if (best.row >= 0 && best.score >= 3 && best.found?.name) {
    for (const [field, info] of Object.entries(best.found)) map[field] = info.col;
    if (best.found.energy) energyUnit = best.found.energy.unit;
    const headers = ["energy", "carb", "protein", "fat"].filter(f => best.found[f]).map(f => normText(grid[best.row][best.found[f].col]));
    per100 = headers.some(h => h.includes("每100") || h.includes("/100") || h.includes("100g") || h.includes("100克"));
  } else {
    const width = Math.max(0, ...grid.slice(0, 30).map(row => row.length));
    const score = Array.from({length:width}, (_, c) => grid.slice(0, 30).reduce((n, row) => n + (String(row?.[c] ?? "").trim() && sheetNumber(row?.[c]) == null ? 1 : 0), 0));
    let nameCol = 0;
    score.forEach((value, c) => { if (value > score[nameCol]) nameCol = c; });
    map.name = width ? nameCol : null;
    best.row = -1;
  }
  return {headerRow:best.row, map, energyUnit, per100};
}

function rebuildSheetRows() {
  const s = sheetImport, grid = s.grid, map = s.map;
  const start = s.headerRow < 0 ? 0 : s.headerRow + 1;
  const headerName = s.headerRow >= 0 ? normName(cellAt(grid[s.headerRow], map.name)) : "";
  const existing = new Set(state.foods.map(food => normName(food.name)));
  const categoryByName = new Map(state.categories.map(category => [normName(category.name), category.id]));
  const seen = new Set(), rows = [];
  for (let r = start; r < grid.length; r++) {
    const raw = grid[r] || [];
    const name = String(cellAt(raw, map.name) ?? "").trim().slice(0, 70);
    if (!name || /^(合计|总计|小计)[:：]?/.test(name)) continue;
    const key = normName(name);
    if (headerName && key === headerName) continue;
    const c = sheetNumber(cellAt(raw, map.carb));
    const p = sheetNumber(cellAt(raw, map.protein));
    const f = sheetNumber(cellAt(raw, map.fat));
    const energyRaw = sheetNumber(cellAt(raw, map.energy));
    const gramsRaw = sheetNumber(cellAt(raw, map.grams));
    const factor = s.per100 ? (gramsRaw ? gramsRaw / 100 : 1) : 1;
    let kcal = null;
    if (energyRaw != null) kcal = s.energyUnit === "kj" ? energyRaw / KJ_PER_KCAL : energyRaw;
    else if ([c, p, f].every(v => v != null)) kcal = 4 * (c + p) + 9 * f;
    const n = {kcal:scale(kcal, factor), c:scale(c, factor), p:scale(p, factor), f:scale(f, factor)};
    const energyLabel = energyRaw != null && s.energyUnit === "kj" ? {value:scale(energyRaw, factor), unit:"kJ"} : null;
    let grams = gramsRaw, unit = String(cellAt(raw, map.unit) ?? "").trim().slice(0, 12);
    if (s.per100 && !gramsRaw) grams = 100;
    unit = unit || (s.per100 && !gramsRaw ? "100克" : "份");
    let status = "ok";
    if (existing.has(key)) status = "dup";
    else if (seen.has(key)) status = "dupfile";
    seen.add(key);
    rows.push({
      index:rows.length, row:r + 1, name, n, energyLabel, grams, unit,
      price:sheetNumber(cellAt(raw, map.price)),
      category:categoryByName.get(normName(cellAt(raw, map.category))) || "",
      status, missing:[n.kcal, n.c, n.p, n.f].every(v => v == null)
    });
  }
  s.rows = rows;
  s.include = new Set(rows.filter(row => row.status === "ok").map(row => row.index));
}

function sheetOptions(current) {
  const s = sheetImport;
  const header = s.headerRow >= 0 ? s.grid[s.headerRow] : null;
  const width = Math.max(header?.length || 0, ...s.grid.slice(0, 30).map(row => row.length));
  const opts = '<option value="">不使用</option>';
  return opts + Array.from({length:width}, (_, c) => {
    const text = String(header?.[c] ?? "").trim();
    const label = (text || "第 " + colName(c) + " 列") + " · " + colName(c);
    return '<option value="' + c + '" ' + (current === c ? "selected" : "") + ">" + esc(label) + "</option>";
  }).join("");
}

function previewSheet() {
  const s = sheetImport;
  const sheetPicker = s.sheets.length > 1
    ? '<label class="field">工作表<select data-import-sheet>'+s.sheets.map((sheet, i) => '<option value="'+i+'" '+(i===s.sheetIndex?"selected":"")+">"+esc(sheet.name)+"</option>").join("")+"</select></label>"
    : "";
  const mapping = ["name", "energy", "carb", "protein", "fat", "grams", "unit", "price", "category"]
    .map(field => '<label class="field">'+esc(importFields[field].label)+'<select data-import-map="'+field+'">'+sheetOptions(s.map[field])+"</select></label>").join("");
  const basis = '<div class="panel-head compact" style="margin-top:4px"><div class="head-actions">'+
    segment([["serving","每份"],["100","每 100 克"]], s.per100 ? "100" : "serving", "importBasis", true)+
    segment([["kcal","千卡 kcal"],["kj","千焦 kJ"]], s.energyUnit, "importUnit", true)+"</div></div>";
  const venues = state.venues.length
    ? '<div class="check-list" style="margin:6px 0 12px">'+state.venues.map(venue => check("importVenues", venue.id, venue.name)).join("")+"</div>"
    : "";
  const rows = s.rows.slice(0, 400);
  const count = s.include.size;
  const table = rows.length
    ? '<div class="table-wrap"><table><thead><tr><th></th><th>名称</th><th>类别</th><th>热量</th><th>碳水</th><th>蛋白质</th><th>脂肪</th><th>克数</th><th>单位</th><th>价格</th><th>状态</th></tr></thead><tbody>'+
      rows.map(row => {
        const status = row.status === "dup" ? "已有同名" : row.status === "dupfile" ? "文件内重复" : row.missing ? "营养待补" : "可导入";
        const checked = s.include.has(row.index);
        return '<tr><td><input type="checkbox" data-act="importRow" data-arg="'+row.index+'" '+(checked?"checked":"")+' aria-label="选择 '+esc(row.name)+'"></td>'+
          '<td>'+esc(row.name)+"</td><td>"+esc(state.categories.find(c => c.id === row.category)?.name || "未分类")+"</td>"+
          '<td class="num">'+shown(row.n.kcal)+'</td><td class="num">'+shown(row.n.c)+'</td><td class="num">'+shown(row.n.p)+'</td><td class="num">'+shown(row.n.f)+"</td>"+
          '<td class="num">'+(row.grams == null ? "—" : shown(row.grams))+"</td><td>"+esc(row.unit)+"</td>"+
          '<td class="num">'+(row.price == null ? "—" : "¥"+row.price)+"</td><td><small>"+status+"</small></td></tr>";
      }).join("")+"</tbody></table></div>"+(s.rows.length > 400 ? '<p class="section-note">表格较大，仅预览前 400 行；默认选中全部可导入行。</p>' : "")
    : '<p class="empty">没有识别到数据行。请检查表头或列对应关系。</p>';
  const hint = s.map.name == null ? '<p class="section-note">请先选择「食物名称」所在列。</p>' : "";
  return '<div class="field-grid">'+sheetPicker+'</div>'+
    '<details class="setting-detail" open><summary>列对应关系</summary><div class="field-grid">'+mapping+"</div>"+basis+
    '<p class="section-note">热量留空时按碳蛋脂 4/4/9 估算；「每 100 克」会把营养换算成每份（需填克数，未填则按 100 克一份）。补剂可用 kcal 填 0。</p></details>'+
    '<h3 style="margin:4px 0 4px">适用场所（可选）</h3>'+venues+hint+
    '<h3 style="margin:8px 0 4px">识别结果 · '+s.rows.length+' 行</h3>'+table+
    '<div class="form-actions"><span class="small left">已选 '+count+' 种</span>'+
    btn("全选","importAll",undefined,"btn soft")+btn("全不选","importNone",undefined,"btn ghost")+
    btn("取消","close",undefined,"btn ghost")+btn("导入 "+count+" 种食品","importConfirm",undefined,"btn primary")+"</div>";
}

function renderSheetPreview() {
  const top = modal.scrollTop;
  dialog("导入食物表格", previewSheet(), false);
  modal.scrollTop = top;
}

function loadSheetForPreview() {
  const sheet = sheetImport.sheets[sheetImport.sheetIndex];
  sheetImport.grid = sheet.grid;
  Object.assign(sheetImport, detectHeader(sheet));
  rebuildSheetRows();
  renderSheetPreview();
}

/* ---------- 入口 ---------- */
function importSheetDialog() {
  sheetImport = null;
  dialog("导入食物表格",
    '<form data-form="importSheet"><label class="field wide">选择表格文件<input name="sheetFile" type="file" required accept=".xlsx,.xlsm,.csv,.txt"></label>'+
    '<p class="section-note">支持 Excel（.xlsx）和 CSV。会自动识别表头，找到食物名称、热量（kcal/kJ）、碳水、蛋白质、脂肪等列；识别后可在下一步手动调整列对应关系，确认无误再加入食物库。</p>'+
    formAction("识别表格")+"</form>", false);
}

Object.assign(actions, {
  importSheet: importSheetDialog,
  importRow: arg => {
    const index = Number(arg), s = sheetImport;
    if (!s?.rows.some(row => row.index === index)) return;
    if (s.include.has(index)) s.include.delete(index); else s.include.add(index);
    renderSheetPreview();
  },
  importAll: () => { if (!sheetImport) return; sheetImport.rows.forEach(row => sheetImport.include.add(row.index)); renderSheetPreview(); },
  importNone: () => { if (!sheetImport) return; sheetImport.include.clear(); renderSheetPreview(); },
  importBasis: arg => {
    if (!sheetImport) return;
    sheetImport.per100 = arg === "100";
    rebuildSheetRows();
    renderSheetPreview();
  },
  importUnit: arg => {
    if (!sheetImport) return;
    sheetImport.energyUnit = arg === "kj" ? "kj" : "kcal";
    rebuildSheetRows();
    renderSheetPreview();
  },
  importConfirm: () => {
    const s = sheetImport;
    if (!s || !modal.open) return;
    const rows = s.rows.filter(row => s.include.has(row.index));
    if (!rows.length) { toast("先勾选要导入的食品"); return; }
    const venues = [...modal.querySelectorAll('[name="importVenues"]:checked')].map(input => input.value);
    const source = ("表格导入 · " + s.fileName).slice(0, 60);
    for (const row of [...rows].reverse()) {
      state.foods.unshift({
        id:id(), name:row.name, category:row.category, price:row.price, grams:row.grams,
        n:row.n, energyLabel:row.energyLabel, venues, photo:null, unit:row.unit, sides:[],
        source, micro:""
      });
    }
    done();
    sheetImport = null;
    view = "foods"; filter = "all"; libraryTab = "foods"; libraryQuery = "";
    modal.close(); render();
    toast("已导入 " + rows.length + " 种食品，可在食物库编辑类别、价格和图片");
  }
});

forms.importSheet = async data => {
  const file = data.get("sheetFile");
  if (!file?.size) throw new Error("请选择表格文件");
  if (file.size > 15 * 1024 * 1024) throw new Error("表格超过 15 MB，请拆分后再导入");
  toast("正在识别表格…");
  const sheets = await parseSheetFile(file);
  if (!sheets.length || !sheets.some(sheet => sheet.grid.length)) throw new Error("表格里没有可识别的数据");
  sheetImport = {fileName:file.name, sheets, sheetIndex:0, headerRow:-1, grid:[], map:{}, energyUnit:"kcal", per100:false, rows:[], include:new Set()};
  loadSheetForPreview();
};

document.addEventListener("change", event => {
  const el = event.target;
  if (el.dataset.importSheet !== undefined && el.closest("#dialog")) {
    sheetImport.sheetIndex = Number(el.value);
    sheetImport.grid = sheetImport.sheets[sheetImport.sheetIndex].grid;
    Object.assign(sheetImport, detectHeader(sheetImport.sheets[sheetImport.sheetIndex]));
    rebuildSheetRows();
    renderSheetPreview();
    return;
  }
  if (el.dataset.importMap && el.closest("#dialog") && sheetImport) {
    const field = el.dataset.importMap;
    sheetImport.map[field] = el.value === "" ? null : Number(el.value);
    rebuildSheetRows();
    renderSheetPreview();
  }
});
