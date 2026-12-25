// 盤面づくりを画面の裏で行う（操作が止まらないようにする）
importScripts('engine.js');
self.onmessage = function (e) {
  const d = e.data;
  let puz = null;
  try { puz = self.TomoEngine.generate(d.spec, d.seed); } catch (err) { puz = null; }
  self.postMessage({ id: d.id, puz: puz });
};
